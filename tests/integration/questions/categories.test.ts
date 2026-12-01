import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createCategory,
  deleteCategory,
  listCategories,
  reorderCategories,
  updateCategory,
} from '@/modules/questions/categories';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { ensureRoles, makeActor, next, testDb } from '../helpers';

const getSessionUser = vi.fn<() => Promise<AuthContext | null>>();
vi.mock('@/modules/auth/session', () => ({ getSessionUser: () => getSessionUser() }));
vi.mock('@/lib/db', async () => {
  const { createPrismaClient } = await import('@/lib/prisma-client');
  return { prisma: createPrismaClient(process.env.DATABASE_URL) };
});
const route = await import('@/app/api/v1/question-categories/route');

const db = testDb();
const APP = 'http://localhost:3000';
let hr: AuthContext;
const code = () =>
  `C${next()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')}`.slice(0, 25);

beforeAll(async () => {
  await ensureRoles(db);
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
});
beforeEach(() => {
  process.env.APP_URL = APP;
});
afterAll(async () => {
  await db.$disconnect();
});

describe('question categories', () => {
  it('upper-cases the code, appends to the end of the order, rejects duplicates', async () => {
    const c = code();
    const max = await db.questionCategory.aggregate({ _max: { sortOrder: true } });
    const { id } = await createCategory(db, hr, { code: ` ${c.toLowerCase()} `, name: 'Teamwork' });
    const row = await db.questionCategory.findUniqueOrThrow({ where: { id } });
    expect(row.code).toBe(c);
    expect(row.sortOrder).toBe((max._max.sortOrder ?? 0) + 1);
    await expect(createCategory(db, hr, { code: c, name: 'x' })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });

  it('reorders when every id is given exactly once', async () => {
    const all = await db.questionCategory.findMany({
      orderBy: { sortOrder: 'asc' },
      select: { id: true },
    });
    const reversed = all.map((c) => c.id).reverse();
    await reorderCategories(db, hr, { ids: reversed });
    const after = await db.questionCategory.findMany({
      orderBy: { sortOrder: 'asc' },
      select: { id: true },
    });
    expect(after.map((c) => c.id)).toEqual(reversed);
    expect(
      await db.auditLog.count({ where: { action: 'QUESTION_CATEGORY_REORDER' } }),
    ).toBeGreaterThan(0);
  });

  it('rejects a reorder with missing or repeated ids', async () => {
    const all = await db.questionCategory.findMany({ select: { id: true } });
    await expect(
      reorderCategories(db, hr, { ids: all.slice(1).map((c) => c.id) }),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    await expect(
      reorderCategories(db, hr, { ids: [...all.map((c) => c.id), all[0]!.id] }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('refuses to delete a category with questions; deletes an empty one', async () => {
    const used = await createCategory(db, hr, { code: code(), name: 'Used' });
    await db.question.create({
      data: {
        code: `Q${next()}`.toUpperCase().slice(0, 25),
        title: 'q',
        categoryId: used.id,
        type: 'TEXT',
      },
    });
    await expect(deleteCategory(db, hr, used.id)).rejects.toMatchObject({ code: 'CONFLICT' });
    const empty = await createCategory(db, hr, { code: code(), name: 'Empty' });
    await deleteCategory(db, hr, empty.id);
    expect(await db.questionCategory.findUnique({ where: { id: empty.id } })).toBeNull();
  });

  it('deactivation requires question_category.delete', async () => {
    const editor = await makeActor(db, ['question_category.view', 'question_category.edit']);
    const { id } = await createCategory(db, hr, { code: code(), name: 'T' });
    await expect(
      updateCategory(db, editor, id, { version: 1, isActive: false }),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('lists in sort order with question counts', async () => {
    const { items } = await listCategories(db, { pageSize: 100 });
    const orders = items.map((c) => c.sortOrder);
    expect([...orders].sort((a, b) => a - b)).toEqual(orders);
    expect(typeof items[0]!.questionCount).toBe('number');
  });

  it('API: supervisor gets 403', async () => {
    getSessionUser.mockResolvedValue(
      await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'SUPERVISOR')!.permissions),
    );
    expect((await route.GET(new Request(`${APP}/x`), { params: Promise.resolve({}) })).status).toBe(
      403,
    );
  });
});
