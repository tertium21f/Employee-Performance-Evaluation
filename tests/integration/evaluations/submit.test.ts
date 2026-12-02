import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { updateAssignment } from '@/modules/assignments/service';
import { saveDraft } from '@/modules/evaluations/draft';
import { previewScore, submitEvaluation } from '@/modules/evaluations/submit';
import { closePeriod } from '@/modules/periods/lifecycle';
import { getPeriod } from '@/modules/periods/periods';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { ensureRoles, makeActor, makePublishedTemplate, testDb } from '../helpers';
import { makeOpenWorld } from './world';

const db = testDb();
let hr: AuthContext;

beforeAll(async () => {
  await ensureRoles(db);
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
});
afterAll(async () => {
  await db.$disconnect();
  void 0;
});

const SUMMARY = { strengths: 'ตรงต่อเวลา', improvements: 'การสื่อสาร', developmentPlan: 'อบรม WMS' };
const setRequiredSummary = (value: {
  strengths: boolean;
  improvements: boolean;
  developmentPlan: boolean;
}) =>
  db.systemSetting.upsert({
    where: { key: 'evaluation.requireSummaryFields' },
    create: { key: 'evaluation.requireSummaryFields', value },
    update: { value },
  });

/** Saves a draft; `level` 1–5 for every question (or skip some). */
async function draft(
  w: Awaited<ReturnType<typeof makeOpenWorld>>,
  id: string,
  o: { level?: number; skip?: number; summary?: object } = {},
) {
  const e = await db.evaluation.findUniqueOrThrow({ where: { id }, include: { assignment: true } });
  const qs = await db.templateQuestion.findMany({
    where: { section: { templateVersionId: e.assignment.templateVersionId } },
    orderBy: [{ section: { sortOrder: 'asc' } }, { sortOrder: 'asc' }],
    include: { options: { orderBy: { sortOrder: 'asc' } } },
  });
  const answers = qs
    .slice(o.skip ?? 0)
    .map((q) => ({ templateQuestionId: q.id, optionId: q.options[(o.level ?? 5) - 1]!.id }));
  await saveDraft(db, w.supervisorCtx, id, {
    version: e.version,
    answers,
    summary: o.summary ?? SUMMARY,
  });
  return { version: e.version + 1, questions: qs };
}

describe('submitEvaluation', () => {
  it('scores on the server, stores section scores, grade, history, a revision and an audit row', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = w.evaluationOf(w.staff[0]!.id);
    // common level 3 (80) ×40% + functional level 5 (100) ×60% = 92.00 → A
    const e = await db.evaluation.findUniqueOrThrow({
      where: { id },
      include: { assignment: true },
    });
    const qs = await db.templateQuestion.findMany({
      where: { section: { templateVersionId: e.assignment.templateVersionId } },
      orderBy: [{ section: { sortOrder: 'asc' } }, { sortOrder: 'asc' }],
      include: { options: { orderBy: { sortOrder: 'asc' } } },
    });
    await saveDraft(db, w.supervisorCtx, id, {
      version: 1,
      answers: qs.map((q, i) => ({
        templateQuestionId: q.id,
        optionId: q.options[i === 0 ? 2 : 4]!.id,
      })),
      summary: SUMMARY,
    });
    await submitEvaluation(db, w.supervisorCtx, id, { version: 2 });

    const after = await db.evaluation.findUniqueOrThrow({
      where: { id },
      include: { answers: true, sectionScores: true, revisions: true },
    });
    expect(after).toMatchObject({
      status: 'SUBMITTED',
      gradeCode: 'A',
      submitCount: 1,
      version: 3,
    });
    expect(after.finalScore!.toString()).toBe('92');
    expect(after.submittedAt).not.toBeNull();
    expect(after.gradingScaleVersionId).toBe(
      (await getPeriod(db, w.periodId)).gradingScaleVersionId,
    );
    expect(after.sectionScores.map((s) => s.rawScore?.toString()).sort()).toEqual(['100', '80']);
    expect(after.answers.every((a) => a.normalizedScore !== null && a.weightedScore !== null)).toBe(
      true,
    );
    expect(after.revisions).toEqual([
      expect.objectContaining({ revisionNo: 1, trigger: 'SUBMIT' }),
    ]);
    expect(after.revisions[0]!.snapshot).toMatchObject({
      summary: { strengths: 'ตรงต่อเวลา' },
      scores: { final: '92.00', grade: { code: 'A' } },
    });
    expect(
      await db.evaluationStatusHistory.count({
        where: { evaluationId: id, fromStatus: 'IN_PROGRESS', toStatus: 'SUBMITTED' },
      }),
    ).toBe(1);
    const audit = await db.auditLog.findFirstOrThrow({
      where: { recordId: id, action: 'EVALUATION_SUBMIT' },
    });
    expect(audit.newValue).toMatchObject({ finalScore: '92.00', gradeCode: 'A', submitCount: 1 });
  });

  it('refuses a second submit, a concurrent double submit, a closed period, a pending draft and other users (Review Focus 2)', async () => {
    const w = await makeOpenWorld(db, hr, { subordinates: 3 });
    const [a, b, c] = w.staff.map((s) => w.evaluationOf(s.id));
    const { version } = await draft(w, a!);
    await submitEvaluation(db, w.supervisorCtx, a!, { version });
    await expect(submitEvaluation(db, w.supervisorCtx, a!, { version })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    expect(await db.evaluationRevision.count({ where: { evaluationId: a! } })).toBe(1);

    const vb = (await draft(w, b!)).version;
    const both = await Promise.allSettled([
      submitEvaluation(db, w.supervisorCtx, b!, { version: vb }),
      submitEvaluation(db, w.supervisorCtx, b!, { version: vb }),
    ]);
    expect(both.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await db.evaluationRevision.count({ where: { evaluationId: b! } })).toBe(1);

    await expect(submitEvaluation(db, w.supervisorCtx, c!, { version: 1 })).rejects.toMatchObject({
      code: 'CONFLICT',
      message: expect.stringContaining('บันทึกร่าง'),
    });
    await expect(submitEvaluation(db, w.approverCtx, c!, { version: 1 })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    const vc = (await draft(w, c!)).version;
    await closePeriod(db, hr, w.periodId, { version: (await getPeriod(db, w.periodId)).version });
    await expect(submitEvaluation(db, w.supervisorCtx, c!, { version: vc })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });

  it('lists blocking issues per question and summary field; stays IN_PROGRESS (Review Focus 4)', async () => {
    const w = await makeOpenWorld(db, hr, { subordinates: 2 });
    const id = w.evaluationOf(w.staff[0]!.id);
    const { version, questions } = await draft(w, id, { skip: 1, summary: { strengths: '' } });
    try {
      await submitEvaluation(db, w.supervisorCtx, id, { version });
      expect.unreachable();
    } catch (e) {
      const err = e as {
        code: string;
        details: { issues: { code: string; questionId?: string }[]; strengths?: string[] };
      };
      expect(err.code).toBe('VALIDATION');
      expect(err.details.issues).toContainEqual(
        expect.objectContaining({ code: 'REQUIRED_UNANSWERED', questionId: questions[0]!.id }),
      );
      expect(err.details.strengths).toBeDefined();
    }
    expect((await db.evaluation.findUniqueOrThrow({ where: { id } })).status).toBe('IN_PROGRESS');

    await setRequiredSummary({ strengths: false, improvements: false, developmentPlan: false });
    const other = w.evaluationOf(w.staff[1]!.id);
    const d = await draft(w, other, { summary: {} });
    await expect(
      submitEvaluation(db, w.supervisorCtx, other, { version: d.version }),
    ).resolves.toBeDefined();
    await setRequiredSummary({ strengths: true, improvements: true, developmentPlan: true });
  });

  it('a comment-required question without a comment blocks submit (Review Focus 4)', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = w.evaluationOf(w.staff[0]!.id);
    const tpl = await makePublishedTemplate(db, { requireCommentOnFirst: true });
    const assignment = await db.evaluationAssignment.findFirstOrThrow({
      where: { evaluation: { id } },
    });
    await updateAssignment(db, hr, assignment.id, {
      version: assignment.version,
      templateVersionId: tpl.version.id,
    });
    const q = tpl.questions[0]!;
    const { version } = await draft(w, id);
    await expect(submitEvaluation(db, w.supervisorCtx, id, { version })).rejects.toMatchObject({
      code: 'VALIDATION',
      details: {
        issues: expect.arrayContaining([
          expect.objectContaining({ code: 'COMMENT_REQUIRED', questionId: q.id }),
        ]),
      },
    });
  });
});

describe('previewScore', () => {
  it('returns issues and scores; hides scores from the evaluator when the period hides them', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = w.evaluationOf(w.staff[0]!.id);
    await draft(w, id);
    expect(await previewScore(db, w.supervisorCtx, id)).toMatchObject({
      ok: true,
      final: '100.00',
      grade: { code: 'A+' },
      summaryIssues: {},
    });
    await db.evaluationPeriod.update({
      where: { id: w.periodId },
      data: { scoreVisibleToEvaluator: false },
    });
    const hidden = await previewScore(db, w.supervisorCtx, id);
    expect(hidden).toMatchObject({ ok: true, final: null, grade: null });
    expect(hidden.sections.every((s) => s.rawScore === null)).toBe(true);
  });
});
