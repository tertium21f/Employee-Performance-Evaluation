import type { Prisma } from '@/generated/prisma/client';
import { AppError, assertUuid, isPrismaError, parseInput } from '@/lib/errors';
import type { DbClient } from '@/lib/prisma-client';
import { writeAudit } from '@/modules/audit/service';
import type { QuestionTypeValue } from '@/modules/questions/definition';
import { assertFlags } from '@/modules/questions/flags';
import type { AuthContext } from '@/modules/rbac/policy';
import { copyVersionContent } from './copy';
import { draftContentSchema } from './schemas';

type Tx = Prisma.TransactionClient;

export interface VersionQuestion {
  id: string;
  sortOrder: number;
  sourceQuestionId: string | null;
  sourceQuestionRevision: number | null;
  /** revision of the source question in the bank today */
  currentRevision: number | null;
  sourceActive: boolean;
  code: string;
  title: string;
  description: string | null;
  guidance: string | null;
  categoryName: string | null;
  type: QuestionTypeValue;
  config: Record<string, string>;
  options: { id: string; valueLabel: string; description: string | null; score: string }[];
  weight: string;
  isRequired: boolean;
  unansweredPolicy: 'EXCLUDE' | 'ZERO';
  allowNa: boolean;
  requireNaReason: boolean;
  requireComment: boolean;
}
export interface VersionDetail {
  id: string;
  templateId: string;
  templateCode: string;
  versionNo: number;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  name: string;
  description: string | null;
  evaluatorInstructions: string | null;
  publishedAt: string | null;
  publishedBy: string | null;
  version: number;
  sections: {
    id: string;
    sortOrder: number;
    title: string;
    description: string | null;
    weight: string;
    questions: VersionQuestion[];
  }[];
}

const include = {
  template: { select: { code: true } },
  sections: {
    orderBy: { sortOrder: 'asc' },
    include: {
      questions: {
        orderBy: { sortOrder: 'asc' },
        include: {
          options: { orderBy: { sortOrder: 'asc' } },
          sourceQuestion: { select: { revision: true, isActive: true } },
        },
      },
    },
  },
} satisfies Prisma.TemplateVersionInclude;

export async function getVersion(db: DbClient | Tx, id: string): Promise<VersionDetail> {
  assertUuid(id);
  const v = await db.templateVersion.findUnique({ where: { id }, include });
  if (!v) throw new AppError('NOT_FOUND');
  const publisher = v.publishedById
    ? await db.user.findUnique({ where: { id: v.publishedById }, select: { displayName: true } })
    : null;
  return {
    id: v.id,
    templateId: v.templateId,
    templateCode: v.template.code,
    versionNo: v.versionNo,
    status: v.status,
    name: v.name,
    description: v.description,
    evaluatorInstructions: v.evaluatorInstructions,
    publishedAt: v.publishedAt?.toISOString() ?? null,
    publishedBy: publisher?.displayName ?? null,
    version: v.version,
    sections: v.sections.map((s) => ({
      id: s.id,
      sortOrder: s.sortOrder,
      title: s.title,
      description: s.description,
      weight: s.weight.toString(),
      questions: s.questions.map((q) => ({
        id: q.id,
        sortOrder: q.sortOrder,
        sourceQuestionId: q.sourceQuestionId,
        sourceQuestionRevision: q.sourceQuestionRevision,
        currentRevision: q.sourceQuestion?.revision ?? null,
        sourceActive: q.sourceQuestion?.isActive ?? false,
        code: q.code,
        title: q.title,
        description: q.description,
        guidance: q.guidance,
        categoryName: q.categoryName,
        type: q.type,
        config: (q.config ?? {}) as Record<string, string>,
        options: q.options.map((o) => ({
          id: o.id,
          valueLabel: o.valueLabel,
          description: o.description,
          score: o.score.toString(),
        })),
        weight: q.weight.toString(),
        isRequired: q.isRequired,
        unansweredPolicy: q.unansweredPolicy,
        allowNa: q.allowNa,
        requireNaReason: q.requireNaReason,
        requireComment: q.requireComment,
      })),
    })),
  };
}

/** Fields copied from the Question Bank when a question is added or refreshed (D-43). */
interface Snapshot {
  sourceQuestionId: string | null;
  sourceQuestionRevision: number | null;
  code: string;
  title: string;
  description: string | null;
  categoryName: string | null;
  type: QuestionTypeValue;
  config: Record<string, string>;
  options: { valueLabel: string; description: string | null; score: string }[];
}

async function bankSnapshot(tx: Tx, questionId: string) {
  const q = await tx.question.findUnique({
    where: { id: questionId },
    include: { options: { orderBy: { sortOrder: 'asc' } }, category: { select: { name: true } } },
  });
  if (!q) return null;
  const snapshot: Snapshot = {
    sourceQuestionId: q.id,
    sourceQuestionRevision: q.revision,
    code: q.code,
    title: q.title,
    description: q.description,
    categoryName: q.category.name,
    type: q.type,
    config: (q.config ?? {}) as Record<string, string>,
    options: q.options.map((o) => ({
      valueLabel: o.valueLabel,
      description: o.description,
      score: o.score.toString(),
    })),
  };
  return {
    snapshot,
    isActive: q.isActive,
    flags: {
      isRequired: q.isRequired,
      unansweredPolicy: q.unansweredPolicy,
      allowNa: q.allowNa,
      requireNaReason: q.requireNaReason,
      requireComment: q.requireComment,
    },
  };
}

const invalid = (path: string, message: string): never => {
  throw new AppError('VALIDATION', message, { [path]: [message] });
};

export async function saveDraftContent(db: DbClient, actor: AuthContext, id: string, raw: unknown) {
  const input = parseInput(draftContentSchema, raw);
  return db.$transaction(async (tx) => {
    const before = await getVersion(tx, id);
    if (before.status !== 'DRAFT') {
      throw new AppError('CONFLICT', 'แบบประเมินเวอร์ชันนี้เผยแพร่แล้ว แก้ไขไม่ได้');
    }
    const locked = await tx.templateVersion.updateMany({
      where: { id, version: input.version, status: 'DRAFT' },
      data: {
        version: { increment: 1 },
        name: input.name,
        description: input.description,
        evaluatorInstructions: input.evaluatorInstructions,
        updatedById: actor.userId,
      },
    });
    if (locked.count === 0) throw new AppError('VERSION_CONFLICT');

    const existing = new Map(before.sections.flatMap((s) => s.questions).map((q) => [q.id, q]));
    const seenSources = new Set<string>();
    const sections = [];
    for (const [si, s] of input.sections.entries()) {
      const questions = [];
      for (const [qi, q] of s.questions.entries()) {
        const path = `sections.${si}.questions.${qi}.`;
        let snapshot: Snapshot;
        let flags = {
          isRequired: q.isRequired,
          unansweredPolicy: q.unansweredPolicy,
          allowNa: q.allowNa,
          requireNaReason: q.requireNaReason,
          requireComment: q.requireComment,
        };
        if (q.id) {
          const old = existing.get(q.id) ?? invalid(`${path}id`, 'ไม่พบคำถามนี้ในแบบประเมินเวอร์ชันนี้');
          snapshot = old;
          if (q.refresh && old.sourceQuestionId) {
            const fresh =
              (await bankSnapshot(tx, old.sourceQuestionId)) ??
              invalid(`${path}refresh`, 'ไม่พบคำถามต้นทางใน Question Bank');
            snapshot = fresh.snapshot;
            flags = fresh.flags;
          }
        } else {
          const fresh = await bankSnapshot(tx, q.sourceQuestionId!);
          if (!fresh || !fresh.isActive) {
            invalid(`${path}sourceQuestionId`, 'ไม่พบคำถาม หรือคำถามถูกปิดใช้งาน');
          }
          snapshot = fresh!.snapshot;
        }
        if (snapshot.sourceQuestionId) {
          if (seenSources.has(snapshot.sourceQuestionId)) {
            invalid(`${path}sourceQuestionId`, 'คำถามนี้อยู่ในแบบประเมินแล้ว');
          }
          seenSources.add(snapshot.sourceQuestionId);
        }
        assertFlags({ ...flags, type: snapshot.type }, path);
        questions.push({
          sortOrder: qi + 1,
          sourceQuestionId: snapshot.sourceQuestionId,
          sourceQuestionRevision: snapshot.sourceQuestionRevision,
          code: snapshot.code,
          title: snapshot.title,
          description: snapshot.description,
          categoryName: snapshot.categoryName,
          type: snapshot.type,
          config: snapshot.config,
          guidance: q.guidance,
          weight: snapshot.type === 'TEXT' ? '0' : q.weight,
          ...flags,
          options: {
            create: snapshot.options.map((o, i) => ({
              sortOrder: i + 1,
              valueLabel: o.valueLabel,
              description: o.description,
              score: o.score,
            })),
          },
        });
      }
      sections.push({ ...s, sortOrder: si + 1, questions });
    }

    // Draft rows are replaced wholesale (D-44); published versions are never touched here.
    await tx.templateSection.deleteMany({ where: { templateVersionId: id } });
    for (const s of sections) {
      await tx.templateSection.create({
        data: {
          templateVersionId: id,
          sortOrder: s.sortOrder,
          title: s.title,
          description: s.description,
          weight: s.weight,
          questions: { create: s.questions },
        },
      });
    }
    const after = await getVersion(tx, id);
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'TEMPLATE_VERSION_UPDATE',
      module: 'template',
      recordId: id,
      previousValue: before,
      newValue: after,
    });
    return after;
  });
}

const DRAFT_EXISTS = 'มีเวอร์ชันร่างอยู่แล้ว กรุณาแก้ไขหรือลบเวอร์ชันร่างเดิมก่อน';

export async function createVersion(db: DbClient, actor: AuthContext, templateId: string) {
  assertUuid(templateId);
  try {
    return await db.$transaction(async (tx) => {
      const versions = await tx.templateVersion.findMany({
        where: { templateId },
        orderBy: { versionNo: 'desc' },
      });
      const latest = versions[0];
      if (!latest) throw new AppError('NOT_FOUND');
      if (versions.some((v) => v.status === 'DRAFT')) throw new AppError('CONFLICT', DRAFT_EXISTS);
      const v = await tx.templateVersion.create({
        data: {
          templateId,
          versionNo: latest.versionNo + 1,
          name: latest.name,
          description: latest.description,
          evaluatorInstructions: latest.evaluatorInstructions,
          createdById: actor.userId,
          updatedById: actor.userId,
        },
        select: { id: true },
      });
      await copyVersionContent(tx, latest.id, v.id);
      await writeAudit(tx, {
        userId: actor.userId,
        action: 'TEMPLATE_VERSION_CREATE',
        module: 'template',
        recordId: v.id,
        newValue: { templateId, versionNo: latest.versionNo + 1, copiedFrom: latest.id },
      });
      return v;
    });
  } catch (e) {
    // a concurrent request created the draft first (one-draft index / version_no unique)
    if (isPrismaError(e, 'P2002')) throw new AppError('CONFLICT', DRAFT_EXISTS);
    throw e;
  }
}

export async function deleteDraft(db: DbClient, actor: AuthContext, id: string) {
  await db.$transaction(async (tx) => {
    const before = await getVersion(tx, id);
    if (before.status !== 'DRAFT') {
      throw new AppError('CONFLICT', 'ลบได้เฉพาะเวอร์ชันร่าง เวอร์ชันที่เผยแพร่แล้วให้ใช้ Archive แทน');
    }
    if ((await tx.templateVersion.count({ where: { templateId: before.templateId } })) === 1) {
      throw new AppError(
        'CONFLICT',
        'เวอร์ชันนี้เป็นเวอร์ชันเดียวของแบบประเมิน หากไม่ต้องการแล้วให้ลบแบบประเมินแทน',
      );
    }
    await tx.templateVersion.delete({ where: { id } });
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'TEMPLATE_VERSION_DELETE',
      module: 'template',
      recordId: id,
      previousValue: before,
    });
  });
}
