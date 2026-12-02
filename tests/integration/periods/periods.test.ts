import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createPeriod,
  deletePeriod,
  getPeriod,
  listPeriods,
  listPeriodsQuery,
  updatePeriod,
} from '@/modules/periods/periods';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { ensureRoles, makeActor, makeAssignmentRow, testDb, uniqueCode } from '../helpers';

const db = testDb();
let hr: AuthContext;

beforeAll(async () => {
  await ensureRoles(db);
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
});
afterAll(async () => {
  await db.$disconnect();
});

const input = (o: Record<string, unknown> = {}) => ({
  code: uniqueCode('PER'),
  name: 'Annual Evaluation 2026',
  year: 2026,
  performanceStart: '2026-01-01',
  performanceEnd: '2026-12-31',
  openDate: '2026-12-01',
  dueDate: '2026-12-15',
  approvalDueDate: '2026-12-31',
  ...o,
});
const setStatus = (id: string, status: 'OPEN' | 'CLOSED' | 'ARCHIVED') =>
  db.evaluationPeriod.update({ where: { id }, data: { status } });

describe('period service', () => {
  it('creates a DRAFT period with an audit row', async () => {
    const { id } = await createPeriod(db, hr, input({ description: 'รอบประจำปี' }));
    const p = await getPeriod(db, id);
    expect(p).toMatchObject({
      status: 'DRAFT',
      dueDate: '2026-12-15',
      description: 'รอบประจำปี',
      version: 1,
      participantCount: 0,
    });
    expect(await db.auditLog.count({ where: { recordId: id, action: 'PERIOD_CREATE' } })).toBe(1);
  });

  it('rejects a duplicate code in any case', async () => {
    const code = uniqueCode('DUP');
    await createPeriod(db, hr, input({ code }));
    await expect(createPeriod(db, hr, input({ code: code.toLowerCase() }))).rejects.toMatchObject({
      code: 'CONFLICT',
      details: { code: expect.any(Array) },
    });
  });

  it('edits dates while DRAFT and checks the merged date order', async () => {
    const { id } = await createPeriod(db, hr, input());
    await updatePeriod(db, hr, id, { version: 1, dueDate: '2026-12-20' });
    expect((await getPeriod(db, id)).dueDate).toBe('2026-12-20');
    await expect(
      updatePeriod(db, hr, id, { version: 2, approvalDueDate: '2026-12-19' }),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { approvalDueDate: expect.any(Array) },
    });
    expect(await db.auditLog.count({ where: { recordId: id, action: 'PERIOD_UPDATE' } })).toBe(1);
  });

  it('an OPEN period only takes name/description/score visibility; dates go through extend', async () => {
    const { id } = await createPeriod(db, hr, input());
    await setStatus(id, 'OPEN');
    await expect(
      updatePeriod(db, hr, id, { version: 1, dueDate: '2026-12-20' }),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
      message: expect.stringContaining('ขยายกำหนดเวลา'),
    });
    await updatePeriod(db, hr, id, { version: 1, name: 'ชื่อใหม่', scoreVisibleToEvaluator: false });
    expect(await getPeriod(db, id)).toMatchObject({
      name: 'ชื่อใหม่',
      scoreVisibleToEvaluator: false,
    });
  });

  it('a CLOSED period cannot be updated or deleted (Review Focus 1)', async () => {
    const { id } = await createPeriod(db, hr, input());
    await setStatus(id, 'CLOSED');
    await expect(updatePeriod(db, hr, id, { version: 1, name: 'x' })).rejects.toMatchObject({
      code: 'CONFLICT',
      message: 'รอบที่ปิดแล้วแก้ไขไม่ได้',
    });
    await expect(deletePeriod(db, hr, id)).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('a stale version is a conflict', async () => {
    const { id } = await createPeriod(db, hr, input());
    await updatePeriod(db, hr, id, { version: 1, name: 'A' });
    await expect(updatePeriod(db, hr, id, { version: 1, name: 'B' })).rejects.toMatchObject({
      code: 'VERSION_CONFLICT',
    });
  });

  it('deletes a DRAFT period without assignments only', async () => {
    const { id } = await createPeriod(db, hr, input());
    await deletePeriod(db, hr, id);
    expect(await db.evaluationPeriod.findUnique({ where: { id } })).toBeNull();
    expect(await db.auditLog.count({ where: { recordId: id, action: 'PERIOD_DELETE' } })).toBe(1);

    const used = await createPeriod(db, hr, input());
    await makeAssignmentRow(db, used.id);
    await expect(deletePeriod(db, hr, used.id)).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('lists with status/year/search filters and counts', async () => {
    const tag = uniqueCode('L');
    const a = await createPeriod(db, hr, input({ name: `${tag} Annual`, year: 2031 }));
    const b = await createPeriod(db, hr, input({ name: `${tag} Mid-Year`, year: 2031 }));
    await setStatus(b.id, 'OPEN');
    await makeAssignmentRow(db, b.id);
    const all = await listPeriods(db, { search: tag });
    expect(all.total).toBe(2);
    const open = await listPeriods(
      db,
      listPeriodsQuery.parse({ search: tag, status: 'OPEN', year: '2031' }),
    );
    expect(open.items.map((i) => [i.id, i.assignmentCount])).toEqual([[b.id, 1]]);
    expect(
      (await listPeriods(db, { search: tag, status: 'DRAFT' })).items.map((i) => i.id),
    ).toEqual([a.id]);
    await expect(
      listPeriods(db, listPeriodsQuery.parse(listPeriodsQuery.parse({ status: 'OPEN' }))),
    ).resolves.toBeDefined();
  });
});
