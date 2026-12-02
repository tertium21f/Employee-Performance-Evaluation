import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { AppError, parseInput } from '@/lib/errors';
import type { DbClient } from '@/lib/prisma-client';
import { writeAudit } from '@/modules/audit/service';
import type { GradeItem } from '@/modules/grading';
import { can, type AuthContext } from '@/modules/rbac/policy';
import { getSetting } from '@/modules/settings/service';
import { getVersion } from '@/modules/templates/versions';
import { loadEvaluation, lockEvaluationPeriod, toAnswerDraft, type LoadedEvaluation } from './read';
import { canSeeScores } from './scope';
import { scoreEvaluation, type EvaluationScoreResult } from './score';
import { TRANSITIONS } from './workflow';

type Tx = Prisma.TransactionClient;

const SUMMARY_LABEL = {
  strengths: 'จุดแข็ง',
  improvements: 'จุดที่ควรปรับปรุง',
  developmentPlan: 'แนวทางพัฒนา',
} as const;

async function gradeItemsOf(
  db: DbClient | Tx,
  versionId: string | null,
): Promise<GradeItem[] | null> {
  if (!versionId) return null;
  const items = await db.gradingScaleItem.findMany({
    where: { versionId },
    orderBy: { sortOrder: 'asc' },
  });
  return items.map((i) => ({
    code: i.code,
    label: i.label,
    minScore: i.minScore.toString(),
    minInclusive: i.minInclusive,
  }));
}

/** Scores the answers stored in the database (never values sent by the client). */
async function scoreStored(db: DbClient | Tx, e: LoadedEvaluation) {
  const template = await getVersion(db, e.assignment.templateVersionId);
  const answers = Object.fromEntries(
    e.answers.map((a) => [a.templateQuestionId, toAnswerDraft(a)]),
  );
  const score = scoreEvaluation(template, answers, {
    precision: await getSetting(db as DbClient, 'scoring.decimalPrecision'),
    gradeItems: await gradeItemsOf(db, e.assignment.period.gradingScaleVersionId),
  });
  const required = await getSetting(db as DbClient, 'evaluation.requireSummaryFields');
  const summaryIssues: Record<string, string[]> = {};
  for (const k of Object.keys(SUMMARY_LABEL) as (keyof typeof SUMMARY_LABEL)[]) {
    if (required[k] && !e[k]?.trim()) summaryIssues[k] = [`กรุณากรอก${SUMMARY_LABEL[k]}`];
  }
  return { template, answers, score, summaryIssues };
}

const hideScores = (s: EvaluationScoreResult): EvaluationScoreResult => ({
  ...s,
  final: null,
  finalRaw: null,
  grade: null,
  sections: s.sections.map((x) => ({
    sectionId: x.sectionId,
    rawScore: null,
    weight: x.weight,
    effectiveWeight: '',
    weightedScore: '',
  })),
  questions: [],
});

export async function previewScore(db: DbClient, ctx: AuthContext, id: string) {
  const e = await loadEvaluation(db, ctx, id);
  const { score, summaryIssues } = await scoreStored(db, e);
  const visible = canSeeScores(
    ctx,
    e.assignment.period,
    e.assignment.evaluatorUserId,
    e.assignment.approverUserId,
  );
  return { ...(visible ? score : hideScores(score)), summaryIssues };
}

const submitInput = z.object({ version: z.number().int().min(1) });

export async function submitEvaluation(db: DbClient, ctx: AuthContext, id: string, raw: unknown) {
  const input = parseInput(submitInput, raw);
  return db.$transaction(async (tx) => {
    await lockEvaluationPeriod(tx, id);
    const e = await loadEvaluation(tx, ctx, id);
    if (e.assignment.evaluatorUserId !== ctx.userId) throw new AppError('NOT_FOUND');
    if (!can(ctx, 'evaluation.submit')) throw new AppError('FORBIDDEN');
    if (e.assignment.isCancelled) throw new AppError('CONFLICT', 'การมอบหมายนี้ถูกยกเลิกแล้ว');
    if (e.assignment.period.status !== 'OPEN') throw new AppError('CONFLICT', 'รอบการประเมินปิดแล้ว');
    if (e.status === 'PENDING') throw new AppError('CONFLICT', 'กรุณาบันทึกร่างก่อนส่งแบบประเมิน');
    if (!(TRANSITIONS.SUBMIT.from as readonly string[]).includes(e.status)) {
      throw new AppError('CONFLICT', 'แบบประเมินนี้ส่งแล้ว');
    }
    if (e.version !== input.version) throw new AppError('VERSION_CONFLICT');

    const { answers, score, summaryIssues } = await scoreStored(tx, e);
    if (!score.ok || Object.keys(summaryIssues).length > 0) {
      throw new AppError('VALIDATION', 'แบบประเมินยังไม่ครบ กรุณาแก้ตามรายการ', {
        ...summaryIssues,
        issues: score.issues,
      } as unknown as Record<string, string[]>);
    }

    // claim the submit first: a second (or concurrent) submit finds nothing to update (Design §7)
    const now = new Date();
    const claimed = await tx.evaluation.updateMany({
      where: { id, version: input.version, status: 'IN_PROGRESS' },
      data: {
        status: TRANSITIONS.SUBMIT.to,
        version: { increment: 1 },
        submittedAt: now,
        submitCount: { increment: 1 },
        calculatedAt: now,
        finalScoreRaw: score.finalRaw,
        finalScore: score.final,
        gradeCode: score.grade?.code ?? null,
        gradeLabel: score.grade?.label ?? null,
        gradingScaleVersionId: e.assignment.period.gradingScaleVersionId,
        scoreBreakdown: {
          sections: score.sections,
          questions: score.questions,
        } as unknown as Prisma.InputJsonValue,
      },
    });
    if (claimed.count === 0) throw new AppError('VERSION_CONFLICT');

    for (const q of score.questions) {
      await tx.evaluationAnswer.updateMany({
        where: { evaluationId: id, templateQuestionId: q.questionId },
        data: {
          normalizedScore: q.normalized,
          effectiveWeight: q.effectiveWeight,
          weightedScore: q.weightedScore,
        },
      });
    }
    await tx.evaluationSectionScore.deleteMany({ where: { evaluationId: id } });
    for (const s of score.sections.filter((x) => x.rawScore !== null)) {
      await tx.evaluationSectionScore.create({
        data: {
          evaluationId: id,
          templateSectionId: s.sectionId,
          rawScore: s.rawScore,
          sectionWeight: s.weight,
          effectiveWeight: s.effectiveWeight,
          weightedScore: s.weightedScore,
        },
      });
    }
    await tx.evaluationStatusHistory.create({
      data: {
        evaluationId: id,
        fromStatus: e.status,
        toStatus: TRANSITIONS.SUBMIT.to,
        actorUserId: ctx.userId,
      },
    });
    const last = await tx.evaluationRevision.findFirst({
      where: { evaluationId: id },
      orderBy: { revisionNo: 'desc' },
    });
    const summary = {
      strengths: e.strengths,
      improvements: e.improvements,
      developmentPlan: e.developmentPlan,
      additionalComments: e.additionalComments,
    };
    await tx.evaluationRevision.create({
      data: {
        evaluationId: id,
        revisionNo: (last?.revisionNo ?? 0) + 1,
        trigger: 'SUBMIT',
        createdById: ctx.userId,
        snapshot: {
          answers,
          summary,
          scores: {
            final: score.final,
            finalRaw: score.finalRaw,
            grade: score.grade,
            sections: score.sections,
          },
        } as unknown as Prisma.InputJsonValue,
      },
    });
    await writeAudit(tx, {
      userId: ctx.userId,
      action: 'EVALUATION_SUBMIT',
      module: 'evaluation',
      recordId: id,
      newValue: {
        finalScore: score.final,
        gradeCode: score.grade?.code ?? null,
        submitCount: e.submitCount + 1,
      },
    });
    return { version: input.version + 1 };
  });
}
