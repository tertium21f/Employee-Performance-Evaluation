import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { codeSchema } from '@/lib/codes';
import { AppError, assertUuid, parseInput } from '@/lib/errors';
import { optionalText, paginationSchema } from '@/lib/list-query';
import type { DbClient } from '@/lib/prisma-client';
import { writeAudit } from '@/modules/audit/service';
import { can, type AuthContext } from '@/modules/rbac/policy';

type Tx = Prisma.TransactionClient;

export const categoryInput = z.object({
  code: codeSchema,
  name: z.string().trim().min(1).max(200),
});
export const categoryUpdate = z.object({
  version: z.number().int().positive(),
  code: codeSchema.optional(),
  name: z.string().trim().min(1).max(200).optional(),
  isActive: z.boolean().optional(),
});
export const listCategoriesQuery = paginationSchema.extend({
  search: optionalText,
  active: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
const reorderInput = z.object({ ids: z.array(z.uuid()).min(1) });

export interface CategoryItem {
  id: string;
  code: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  questionCount: number;
  version: number;
}

const select = {
  id: true,
  code: true,
  name: true,
  sortOrder: true,
  isActive: true,
  version: true,
  _count: { select: { questions: true } },
} satisfies Prisma.QuestionCategorySelect;

const toItem = (c: Prisma.QuestionCategoryGetPayload<{ select: typeof select }>): CategoryItem => ({
  id: c.id,
  code: c.code,
  name: c.name,
  sortOrder: c.sortOrder,
  isActive: c.isActive,
  questionCount: c._count.questions,
  version: c.version,
});

export async function listCategories(db: DbClient, raw: unknown) {
  const q = parseInput(listCategoriesQuery, raw);
  const where: Prisma.QuestionCategoryWhereInput = {
    ...(q.active === undefined ? {} : { isActive: q.active }),
    ...(q.search
      ? {
          OR: [
            { code: { contains: q.search, mode: 'insensitive' } },
            { name: { contains: q.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
  const [rows, total] = await Promise.all([
    db.questionCategory.findMany({
      where,
      select,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
    db.questionCategory.count({ where }),
  ]);
  return { items: rows.map(toItem), total };
}

export async function getCategory(db: DbClient | Tx, id: string): Promise<CategoryItem> {
  assertUuid(id);
  const c = await db.questionCategory.findUnique({ where: { id }, select });
  if (!c) throw new AppError('NOT_FOUND');
  return toItem(c);
}

async function assertCodeFree(tx: Tx, code: string, exceptId?: string) {
  const found = await tx.questionCategory.findUnique({ where: { code } });
  if (found && found.id !== exceptId) throw new AppError('CONFLICT', 'รหัสหมวดหมู่นี้ถูกใช้แล้ว');
}

export async function createCategory(db: DbClient, actor: AuthContext, raw: unknown) {
  const input = parseInput(categoryInput, raw);
  return db.$transaction(async (tx) => {
    await assertCodeFree(tx, input.code);
    const max = await tx.questionCategory.aggregate({ _max: { sortOrder: true } });
    const c = await tx.questionCategory.create({
      data: {
        code: input.code,
        name: input.name,
        sortOrder: (max._max.sortOrder ?? 0) + 1,
        createdById: actor.userId,
        updatedById: actor.userId,
      },
      select: { id: true },
    });
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'QUESTION_CATEGORY_CREATE',
      module: 'question_category',
      recordId: c.id,
      newValue: input,
    });
    return c;
  });
}

export async function updateCategory(db: DbClient, actor: AuthContext, id: string, raw: unknown) {
  const input = parseInput(categoryUpdate, raw);
  await db.$transaction(async (tx) => {
    const before = await getCategory(tx, id);
    if (before.version !== input.version) throw new AppError('VERSION_CONFLICT');
    if (input.code && input.code !== before.code) await assertCodeFree(tx, input.code, id);
    if (
      input.isActive !== undefined &&
      input.isActive !== before.isActive &&
      !can(actor, 'question_category.delete')
    ) {
      throw new AppError('FORBIDDEN');
    }
    const updated = await tx.questionCategory.updateMany({
      where: { id, version: input.version },
      data: {
        code: input.code,
        name: input.name,
        isActive: input.isActive,
        version: { increment: 1 },
        updatedById: actor.userId,
      },
    });
    if (updated.count === 0) throw new AppError('VERSION_CONFLICT');
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'QUESTION_CATEGORY_UPDATE',
      module: 'question_category',
      recordId: id,
      previousValue: before,
      newValue: await getCategory(tx, id),
    });
  });
}

export async function deleteCategory(db: DbClient, actor: AuthContext, id: string) {
  await db.$transaction(async (tx) => {
    const before = await getCategory(tx, id);
    if (before.questionCount > 0) {
      throw new AppError('CONFLICT', 'หมวดหมู่นี้มีคำถามอยู่ ไม่สามารถลบได้ กรุณาปิดใช้งานแทน');
    }
    await tx.questionCategory.delete({ where: { id } });
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'QUESTION_CATEGORY_DELETE',
      module: 'question_category',
      recordId: id,
      previousValue: before,
    });
  });
}

/** Requirements §4.5: display order. The full list must be sent so the result is unambiguous. */
export async function reorderCategories(db: DbClient, actor: AuthContext, raw: unknown) {
  const { ids } = parseInput(reorderInput, raw);
  await db.$transaction(async (tx) => {
    const all = await tx.questionCategory.findMany({
      select: { id: true },
      orderBy: { sortOrder: 'asc' },
    });
    const known = new Set(all.map((c) => c.id));
    if (
      new Set(ids).size !== ids.length ||
      ids.length !== known.size ||
      ids.some((i) => !known.has(i))
    ) {
      throw new AppError('VALIDATION', 'รายการหมวดหมู่ไม่ครบหรือซ้ำกัน กรุณาโหลดหน้าใหม่แล้วลองอีกครั้ง');
    }
    for (const [index, id] of ids.entries()) {
      await tx.questionCategory.update({
        where: { id },
        data: { sortOrder: index + 1, updatedById: actor.userId },
      });
    }
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'QUESTION_CATEGORY_REORDER',
      module: 'question_category',
      previousValue: all.map((c) => c.id),
      newValue: ids,
    });
  });
}
