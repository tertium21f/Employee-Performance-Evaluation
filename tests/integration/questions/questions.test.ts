import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCategory } from '@/modules/questions/categories';
import {
  createQuestion,
  deleteQuestion,
  duplicateQuestion,
  getQuestion,
  listQuestions,
  listQuestionsQuery,
  updateQuestion,
} from '@/modules/questions/service';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { ensureRoles, makeActor, makeDraftTemplate, makeEmployee, next, testDb } from '../helpers';

const db = testDb();
let hr: AuthContext;
let categoryId: string;
const code = (p = 'Q') =>
  `${p}${next()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')}`.slice(0, 25);
const scale = (scores = ['20', '50', '80', '90', '100']) =>
  scores.map((score, i) => ({ valueLabel: String(i + 1), description: `ระดับ ${i + 1}`, score }));

beforeAll(async () => {
  await ensureRoles(db);
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
  categoryId = (await createCategory(db, hr, { code: code('CAT'), name: 'Common' })).id;
});
afterAll(async () => {
  await db.$disconnect();
});

const input = (o: Record<string, unknown> = {}) => ({
  code: code(),
  title: 'ความรับผิดชอบ',
  description: null,
  categoryId,
  type: 'RATING',
  options: scale(),
  config: {},
  isRequired: true,
  unansweredPolicy: 'EXCLUDE',
  allowNa: false,
  requireNaReason: false,
  requireComment: false,
  departmentIds: [],
  positionIds: [],
  ...o,
});

describe('question service', () => {
  it('creates a rating question with ordered options, revision 1 and an audit row', async () => {
    const { id } = await createQuestion(db, hr, input());
    const q = await getQuestion(db, id);
    expect(q.options.map((o) => o.score)).toEqual(['20', '50', '80', '90', '100']);
    expect(q.revision).toBe(1);
    expect(await db.auditLog.count({ where: { recordId: id, action: 'QUESTION_CREATE' } })).toBe(1);
  });

  it('accepts an 11-level 0–10 scale with unordered scores, rejects duplicate labels and all-zero scores', async () => {
    const levels = ['0', '10', '5', '20', '30', '40', '50', '60', '70', '80', '100'].map(
      (score, i) => ({
        valueLabel: String(i),
        description: null,
        score,
      }),
    );
    await expect(createQuestion(db, hr, input({ options: levels }))).resolves.toHaveProperty('id');
    await expect(
      createQuestion(
        db,
        hr,
        input({
          options: [
            { valueLabel: '3', score: '1' },
            { valueLabel: ' 3 ', score: '2' },
          ],
        }),
      ),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { 'options.1.valueLabel': expect.any(Array) },
    });
    await expect(
      createQuestion(db, hr, input({ options: scale(['0', '0']) })),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });

  it('switching type leaves no stale options or config', async () => {
    const { id } = await createQuestion(db, hr, input());
    await updateQuestion(db, hr, id, { version: 1, type: 'TEXT' });
    expect(await db.questionOption.count({ where: { questionId: id } })).toBe(0);
    expect((await db.question.findUniqueOrThrow({ where: { id } })).config).toEqual({});
    await updateQuestion(db, hr, id, {
      version: 2,
      type: 'NUMERIC',
      config: { min: '0', max: '10' },
    });
    const q = await getQuestion(db, id);
    expect(q).toMatchObject({ type: 'NUMERIC', config: { min: '0', max: '10' }, options: [] });
  });

  it('validates flag combinations', async () => {
    await expect(
      createQuestion(db, hr, input({ allowNa: false, requireNaReason: true })),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    await expect(
      createQuestion(db, hr, input({ isRequired: true, unansweredPolicy: 'ZERO' })),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(
      createQuestion(
        db,
        hr,
        input({ type: 'TEXT', options: [], isRequired: false, unansweredPolicy: 'ZERO' }),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('bumps revision for content edits only', async () => {
    const emp = await makeEmployee(db);
    const { id } = await createQuestion(db, hr, input());
    await updateQuestion(db, hr, id, { version: 1, title: 'ใหม่' });
    expect((await getQuestion(db, id)).revision).toBe(2);
    await updateQuestion(db, hr, id, { version: 2, isActive: false });
    await updateQuestion(db, hr, id, { version: 3, departmentIds: [emp.departmentId] });
    expect((await getQuestion(db, id)).revision).toBe(2);
  });

  it('a question used by a template can be edited (template copy untouched) but not deleted', async () => {
    const { id } = await createQuestion(db, hr, input());
    const { section } = await makeDraftTemplate(db);
    const tq = await db.templateQuestion.create({
      data: {
        sectionId: section.id,
        sortOrder: 9,
        sourceQuestionId: id,
        sourceQuestionRevision: 1,
        code: 'COPY',
        title: 'ความรับผิดชอบ',
        type: 'RATING',
        weight: 50,
      },
    });
    await updateQuestion(db, hr, id, { version: 1, title: 'แก้แล้ว', options: scale(['10', '100']) });
    const after = await db.templateQuestion.findUniqueOrThrow({ where: { id: tq.id } });
    expect(after.title).toBe('ความรับผิดชอบ');
    expect(after.weight.toString()).toBe('50');
    expect((await getQuestion(db, id)).usageCount).toBe(1);
    await expect(deleteQuestion(db, hr, id)).rejects.toMatchObject({ code: 'CONFLICT' });

    const unused = await createQuestion(db, hr, input());
    await deleteQuestion(db, hr, unused.id);
    expect(await db.question.findUnique({ where: { id: unused.id } })).toBeNull();
    expect(
      await db.auditLog.count({ where: { recordId: unused.id, action: 'QUESTION_DELETE' } }),
    ).toBe(1);
  });

  it('duplicates with non-colliding codes that fit in 30 characters', async () => {
    const base = await createQuestion(db, hr, input({ code: code('DUP') }));
    const baseCode = (await getQuestion(db, base.id)).code;
    const codes: string[] = [];
    for (let i = 0; i < 3; i++)
      codes.push((await getQuestion(db, (await duplicateQuestion(db, hr, base.id)).id)).code);
    expect(codes).toEqual([`${baseCode}-COPY`, `${baseCode}-COPY-2`, `${baseCode}-COPY-3`]);
    const copy = await getQuestion(db, (await duplicateQuestion(db, hr, base.id)).id);
    expect(copy.title).toContain('(สำเนา)');
    expect(copy.options).toHaveLength(5);

    const long = await createQuestion(
      db,
      hr,
      input({ code: 'L'.repeat(18) + code('X').slice(-12) }),
    );
    const longCopy = await getQuestion(db, (await duplicateQuestion(db, hr, long.id)).id);
    expect(longCopy.code.length).toBeLessThanOrEqual(30);
    expect(longCopy.code.endsWith('-COPY')).toBe(true);
  });

  it('filters by department include general questions; search and type filter work', async () => {
    const [a, b] = [await makeEmployee(db), await makeEmployee(db)];
    const tag = next().replace(/[^a-z0-9]/gi, '');
    const qa = await createQuestion(
      db,
      hr,
      input({ title: `F${tag} A`, departmentIds: [a.departmentId] }),
    );
    const general = await createQuestion(db, hr, input({ title: `F${tag} G` }));
    await createQuestion(db, hr, input({ title: `F${tag} B`, departmentIds: [b.departmentId] }));
    const { items } = await listQuestions(db, {
      search: `F${tag}`,
      departmentId: a.departmentId,
      pageSize: 50,
    });
    expect(items.map((q) => q.id).sort()).toEqual([qa.id, general.id].sort());
    const numeric = await listQuestions(db, { search: `F${tag}`, type: 'NUMERIC' });
    expect(numeric.total).toBe(0);
  });

  it('rejects a stale version and an inactive category', async () => {
    const { id } = await createQuestion(db, hr, input());
    await updateQuestion(db, hr, id, { version: 1, title: 'A' });
    await expect(updateQuestion(db, hr, id, { version: 1, title: 'B' })).rejects.toMatchObject({
      code: 'VERSION_CONFLICT',
    });
    const closed = await createCategory(db, hr, { code: code('CC'), name: 'Closed' });
    await db.questionCategory.update({ where: { id: closed.id }, data: { isActive: false } });
    await expect(createQuestion(db, hr, input({ categoryId: closed.id }))).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });
});

describe('question service — review fixes', () => {
  it('rejects requireComment on TEXT questions (no comment box for free text)', async () => {
    await expect(
      createQuestion(
        db,
        hr,
        input({ type: 'TEXT', options: [], isRequired: false, requireComment: true }),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION', details: { requireComment: expect.any(Array) } });
    const { id } = await createQuestion(db, hr, input({ requireComment: true }));
    await expect(updateQuestion(db, hr, id, { version: 1, type: 'TEXT' })).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });

  it('keeps the copy suffix when the title is already at the 300-character limit', async () => {
    const { id } = await createQuestion(db, hr, input({ title: 'ก'.repeat(300) }));
    const copy = await getQuestion(db, (await duplicateQuestion(db, hr, id)).id);
    expect(copy.title.length).toBeLessThanOrEqual(300);
    expect(copy.title.endsWith(' (สำเนา)')).toBe(true);
  });

  it('changing isActive requires question.delete', async () => {
    const editor = await makeActor(db, ['question.view', 'question.edit']);
    const { id } = await createQuestion(db, hr, input());
    await expect(
      updateQuestion(db, editor, id, { version: 1, isActive: false }),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('lists with an already-parsed active filter (pages parse search params first)', async () => {
    const parsed = listQuestionsQuery.parse({ active: 'true' });
    await expect(listQuestions(db, parsed)).resolves.toMatchObject({ total: expect.any(Number) });
  });
});
