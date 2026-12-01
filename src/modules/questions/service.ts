import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { CODE_MAX_LENGTH, codeSchema } from '@/lib/codes';
import { AppError, assertUuid, parseInput } from '@/lib/errors';
import { optionalText, paginationSchema, activeFilter } from '@/lib/list-query';
import type { DbClient } from '@/lib/prisma-client';
import { writeAudit } from '@/modules/audit/service';
import { can, type AuthContext } from '@/modules/rbac/policy';
import {
  assertScorableDefinition,
  QUESTION_TYPES,
  questionDefinitionSchema,
  type QuestionDefinition,
  type QuestionTypeValue,
} from './definition';

type Tx = Prisma.TransactionClient;

const baseFields = {
  code: codeSchema,
  title: z.string().trim().min(1, 'กรุณากรอกหัวข้อคำถาม').max(300),
  description: z
    .string()
    .trim()
    .max(2000)
    .nullish()
    .transform((v) => v || null),
  categoryId: z.uuid(),
  isRequired: z.boolean(),
  unansweredPolicy: z.enum(['EXCLUDE', 'ZERO']),
  allowNa: z.boolean(),
  requireNaReason: z.boolean(),
  requireComment: z.boolean(),
  departmentIds: z.array(z.uuid()).max(100),
  positionIds: z.array(z.uuid()).max(200),
};
const createBase = z.object(baseFields);
const updateBase = z
  .object(baseFields)
  .partial()
  .extend({
    version: z.number().int().positive(),
    isActive: z.boolean().optional(),
    type: z.enum(QUESTION_TYPES).optional(),
    options: z.unknown().optional(),
    config: z.unknown().optional(),
  });

export const listQuestionsQuery = paginationSchema.extend({
  search: optionalText,
  categoryId: z
    .uuid()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  type: z
    .enum(QUESTION_TYPES)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  active: activeFilter,
  departmentId: z
    .uuid()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  positionId: z
    .uuid()
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

export interface QuestionListItem {
  id: string;
  code: string;
  title: string;
  type: QuestionTypeValue;
  category: { id: string; name: string };
  isRequired: boolean;
  allowNa: boolean;
  isActive: boolean;
  revision: number;
  usageCount: number;
  departmentNames: string[];
  positionNames: string[];
  version: number;
  updatedAt: string;
}
export interface QuestionDetail extends QuestionListItem {
  description: string | null;
  unansweredPolicy: 'EXCLUDE' | 'ZERO';
  requireNaReason: boolean;
  requireComment: boolean;
  config: unknown;
  options: { id: string; valueLabel: string; description: string | null; score: string }[];
  departmentIds: string[];
  positionIds: string[];
  createdAt: string;
}

const select = {
  id: true,
  code: true,
  title: true,
  description: true,
  type: true,
  config: true,
  isRequired: true,
  unansweredPolicy: true,
  allowNa: true,
  requireNaReason: true,
  requireComment: true,
  isActive: true,
  revision: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  category: { select: { id: true, name: true } },
  options: {
    orderBy: { sortOrder: 'asc' },
    select: { id: true, valueLabel: true, description: true, score: true },
  },
  departments: { select: { department: { select: { id: true, name: true } } } },
  positions: { select: { position: { select: { id: true, name: true } } } },
  _count: { select: { templateQuestions: true } },
} satisfies Prisma.QuestionSelect;
type Row = Prisma.QuestionGetPayload<{ select: typeof select }>;

function toDetail(q: Row): QuestionDetail {
  return {
    id: q.id,
    code: q.code,
    title: q.title,
    description: q.description,
    type: q.type,
    category: q.category,
    isRequired: q.isRequired,
    unansweredPolicy: q.unansweredPolicy,
    allowNa: q.allowNa,
    requireNaReason: q.requireNaReason,
    requireComment: q.requireComment,
    isActive: q.isActive,
    revision: q.revision,
    usageCount: q._count.templateQuestions,
    config: q.config,
    options: q.options.map((o) => ({ ...o, score: o.score.toString() })),
    departmentIds: q.departments.map((d) => d.department.id),
    departmentNames: q.departments.map((d) => d.department.name),
    positionIds: q.positions.map((p) => p.position.id),
    positionNames: q.positions.map((p) => p.position.name),
    version: q.version,
    createdAt: q.createdAt.toISOString(),
    updatedAt: q.updatedAt.toISOString(),
  };
}

export async function listQuestions(db: DbClient, raw: unknown) {
  const q = parseInput(listQuestionsQuery, raw);
  const where: Prisma.QuestionWhereInput = {
    AND: [
      q.categoryId ? { categoryId: q.categoryId } : {},
      q.type ? { type: q.type } : {},
      q.active === undefined ? {} : { isActive: q.active },
      // a question without departments applies to every department
      q.departmentId
        ? {
            OR: [
              { departments: { some: { departmentId: q.departmentId } } },
              { departments: { none: {} } },
            ],
          }
        : {},
      q.positionId
        ? {
            OR: [
              { positions: { some: { positionId: q.positionId } } },
              { positions: { none: {} } },
            ],
          }
        : {},
      q.search
        ? {
            OR: [
              { code: { contains: q.search, mode: 'insensitive' } },
              { title: { contains: q.search, mode: 'insensitive' } },
            ],
          }
        : {},
    ],
  };
  const [rows, total] = await Promise.all([
    db.question.findMany({
      where,
      select,
      orderBy: [{ category: { sortOrder: 'asc' } }, { code: 'asc' }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
    db.question.count({ where }),
  ]);
  return { items: rows.map((r): QuestionListItem => toDetail(r)), total };
}

export async function getQuestion(db: DbClient | Tx, id: string): Promise<QuestionDetail> {
  assertUuid(id);
  const q = await db.question.findUnique({ where: { id }, select });
  if (!q) throw new AppError('NOT_FOUND');
  return toDetail(q);
}

interface Flags {
  type: QuestionTypeValue;
  isRequired: boolean;
  unansweredPolicy: 'EXCLUDE' | 'ZERO';
  allowNa: boolean;
  requireNaReason: boolean;
  requireComment: boolean;
}
function assertFlags(f: Flags) {
  if (f.requireComment && f.type === 'TEXT') {
    throw new AppError('VALIDATION', 'คำถามแบบข้อความไม่มีช่องความคิดเห็นแยก จึงบังคับความคิดเห็นไม่ได้', {
      requireComment: ['ใช้ไม่ได้กับคำถามแบบข้อความ'],
    });
  }
  if (f.requireNaReason && !f.allowNa) {
    throw new AppError('VALIDATION', 'ต้องเปิดตัวเลือก N/A ก่อนจึงจะบังคับให้ระบุเหตุผลได้', {
      requireNaReason: ['ต้องเปิด N/A ก่อน'],
    });
  }
  if (f.unansweredPolicy === 'ZERO' && (f.isRequired || f.type === 'TEXT')) {
    throw new AppError('VALIDATION', '"นับเป็น 0 เมื่อไม่ตอบ" ใช้ได้เฉพาะคำถามที่ไม่บังคับและนับคะแนน', {
      unansweredPolicy: ['ใช้ได้เฉพาะคำถามที่ไม่บังคับ'],
    });
  }
}

function parseDefinition(raw: unknown): QuestionDefinition {
  const def = parseInput(questionDefinitionSchema, raw);
  assertScorableDefinition(def);
  return def;
}

async function assertReferences(
  tx: Tx,
  categoryId: string,
  departmentIds: string[],
  positionIds: string[],
  keepCategoryId?: string,
) {
  const cat = await tx.questionCategory.findUnique({
    where: { id: categoryId },
    select: { isActive: true },
  });
  if (!cat || (!cat.isActive && categoryId !== keepCategoryId)) {
    throw new AppError('VALIDATION', 'ไม่พบหมวดหมู่ หรือหมวดหมู่ถูกปิดใช้งาน', {
      categoryId: ['ไม่พบหมวดหมู่'],
    });
  }
  if (
    (await tx.department.count({ where: { id: { in: departmentIds } } })) !==
    new Set(departmentIds).size
  ) {
    throw new AppError('VALIDATION', 'ไม่พบแผนกที่เลือก', { departmentIds: ['ไม่พบแผนก'] });
  }
  if (
    (await tx.position.count({ where: { id: { in: positionIds } } })) !== new Set(positionIds).size
  ) {
    throw new AppError('VALIDATION', 'ไม่พบตำแหน่งที่เลือก', { positionIds: ['ไม่พบตำแหน่ง'] });
  }
}

const optionRows = (def: QuestionDefinition) =>
  def.options.map((o, i) => ({
    sortOrder: i + 1,
    valueLabel: o.valueLabel,
    description: o.description,
    score: o.score,
  }));

async function assertCodeFree(tx: Tx, code: string, exceptId?: string) {
  const found = await tx.question.findUnique({ where: { code } });
  if (found && found.id !== exceptId) {
    throw new AppError('CONFLICT', 'รหัสคำถามนี้ถูกใช้แล้ว', { code: ['รหัสคำถามซ้ำ'] });
  }
}

export async function createQuestion(db: DbClient, actor: AuthContext, raw: unknown) {
  const base = parseInput(createBase, raw);
  const def = parseDefinition(raw);
  assertFlags({ ...base, type: def.type });
  return db.$transaction(async (tx) => {
    await assertCodeFree(tx, base.code);
    await assertReferences(tx, base.categoryId, base.departmentIds, base.positionIds);
    const q = await tx.question.create({
      data: {
        code: base.code,
        title: base.title,
        description: base.description,
        categoryId: base.categoryId,
        type: def.type,
        config: def.config,
        isRequired: base.isRequired,
        unansweredPolicy: base.unansweredPolicy,
        allowNa: base.allowNa,
        requireNaReason: base.requireNaReason,
        requireComment: base.requireComment,
        createdById: actor.userId,
        updatedById: actor.userId,
        options: { create: optionRows(def) },
        departments: {
          create: [...new Set(base.departmentIds)].map((departmentId) => ({ departmentId })),
        },
        positions: { create: [...new Set(base.positionIds)].map((positionId) => ({ positionId })) },
      },
      select: { id: true },
    });
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'QUESTION_CREATE',
      module: 'question',
      recordId: q.id,
      newValue: await getQuestion(tx, q.id),
    });
    return q;
  });
}

/** Fields whose change alters what evaluators answer or how it scores (D-36). */
const contentKey = (q: QuestionDetail) =>
  JSON.stringify([
    q.title,
    q.description,
    q.type,
    q.config,
    q.options.map((o) => [o.valueLabel, o.description, o.score]),
    q.isRequired,
    q.unansweredPolicy,
    q.allowNa,
    q.requireNaReason,
    q.requireComment,
    q.category.id,
  ]);

export async function updateQuestion(db: DbClient, actor: AuthContext, id: string, raw: unknown) {
  const input = parseInput(updateBase, raw);
  await db.$transaction(async (tx) => {
    const before = await getQuestion(tx, id);
    if (before.version !== input.version) throw new AppError('VERSION_CONFLICT');
    if (
      input.isActive !== undefined &&
      input.isActive !== before.isActive &&
      !can(actor, 'question.delete')
    ) {
      throw new AppError('FORBIDDEN');
    }
    const definitionTouched =
      input.type !== undefined || input.options !== undefined || input.config !== undefined;
    const type = input.type ?? before.type;
    const sameType = type === before.type;
    const def = definitionTouched
      ? parseDefinition({
          type,
          options: input.options ?? (sameType ? before.options : undefined),
          config: input.config ?? (sameType ? before.config : undefined),
        })
      : null;
    const merged = {
      type,
      isRequired: input.isRequired ?? before.isRequired,
      unansweredPolicy: input.unansweredPolicy ?? before.unansweredPolicy,
      allowNa: input.allowNa ?? before.allowNa,
      requireNaReason: input.requireNaReason ?? before.requireNaReason,
      requireComment: input.requireComment ?? before.requireComment,
    };
    assertFlags(merged);
    if (input.code && input.code !== before.code) await assertCodeFree(tx, input.code, id);
    await assertReferences(
      tx,
      input.categoryId ?? before.category.id,
      input.departmentIds ?? before.departmentIds,
      input.positionIds ?? before.positionIds,
      before.category.id,
    );

    const updated = await tx.question.updateMany({
      where: { id, version: input.version },
      data: {
        code: input.code,
        title: input.title,
        description: input.description,
        categoryId: input.categoryId,
        isRequired: input.isRequired,
        unansweredPolicy: input.unansweredPolicy,
        allowNa: input.allowNa,
        requireNaReason: input.requireNaReason,
        requireComment: input.requireComment,
        isActive: input.isActive,
        ...(def ? { type: def.type, config: def.config } : {}),
        version: { increment: 1 },
        updatedById: actor.userId,
      },
    });
    if (updated.count === 0) throw new AppError('VERSION_CONFLICT');
    if (def) {
      await tx.questionOption.deleteMany({ where: { questionId: id } });
      if (def.options.length > 0) {
        await tx.questionOption.createMany({
          data: optionRows(def).map((o) => ({ ...o, questionId: id })),
        });
      }
    }
    if (input.departmentIds) {
      await tx.questionDepartment.deleteMany({ where: { questionId: id } });
      await tx.questionDepartment.createMany({
        data: [...new Set(input.departmentIds)].map((departmentId) => ({
          questionId: id,
          departmentId,
        })),
      });
    }
    if (input.positionIds) {
      await tx.questionPosition.deleteMany({ where: { questionId: id } });
      await tx.questionPosition.createMany({
        data: [...new Set(input.positionIds)].map((positionId) => ({ questionId: id, positionId })),
      });
    }
    let after = await getQuestion(tx, id);
    if (contentKey(after) !== contentKey(before)) {
      await tx.question.update({ where: { id }, data: { revision: { increment: 1 } } });
      after = await getQuestion(tx, id);
    }
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'QUESTION_UPDATE',
      module: 'question',
      recordId: id,
      previousValue: before,
      newValue: after,
    });
  });
}

export async function deleteQuestion(db: DbClient, actor: AuthContext, id: string) {
  await db.$transaction(async (tx) => {
    const before = await getQuestion(tx, id);
    if (before.usageCount > 0) {
      throw new AppError('CONFLICT', 'คำถามนี้ถูกใช้ในแบบประเมินแล้ว ไม่สามารถลบได้ กรุณาปิดใช้งานแทน');
    }
    await tx.question.delete({ where: { id } });
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'QUESTION_DELETE',
      module: 'question',
      recordId: id,
      previousValue: before,
    });
  });
}

async function nextCopyCode(tx: Tx, code: string): Promise<string> {
  for (let n = 1; n < 1000; n++) {
    const suffix = n === 1 ? '-COPY' : `-COPY-${n}`;
    const candidate = `${code.slice(0, CODE_MAX_LENGTH - suffix.length)}${suffix}`;
    if (!(await tx.question.findUnique({ where: { code: candidate }, select: { id: true } })))
      return candidate;
  }
  throw new AppError('CONFLICT', 'ไม่สามารถสร้างรหัสสำเนาได้');
}

const COPY_SUFFIX = ' (สำเนา)';

export async function duplicateQuestion(db: DbClient, actor: AuthContext, id: string) {
  return db.$transaction(async (tx) => {
    const src = await getQuestion(tx, id);
    const code = await nextCopyCode(tx, src.code);
    const q = await tx.question.create({
      data: {
        code,
        title: `${src.title.slice(0, 300 - COPY_SUFFIX.length)}${COPY_SUFFIX}`,
        description: src.description,
        categoryId: src.category.id,
        type: src.type,
        config: (src.config ?? {}) as Prisma.InputJsonValue,
        isRequired: src.isRequired,
        unansweredPolicy: src.unansweredPolicy,
        allowNa: src.allowNa,
        requireNaReason: src.requireNaReason,
        requireComment: src.requireComment,
        createdById: actor.userId,
        updatedById: actor.userId,
        options: {
          create: src.options.map((o, i) => ({
            sortOrder: i + 1,
            valueLabel: o.valueLabel,
            description: o.description,
            score: o.score,
          })),
        },
        departments: { create: src.departmentIds.map((departmentId) => ({ departmentId })) },
        positions: { create: src.positionIds.map((positionId) => ({ positionId })) },
      },
      select: { id: true },
    });
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'QUESTION_DUPLICATE',
      module: 'question',
      recordId: q.id,
      newValue: { sourceId: id, code },
    });
    return q;
  });
}
