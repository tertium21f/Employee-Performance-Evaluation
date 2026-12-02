import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertEmployeeInScope, employeeScopeWhere } from '@/modules/organization/scope';
import { ctxFor, makeDraftTemplate, makeEmployee, makePeriod, makeUser, testDb } from '../helpers';

const db = testDb();
let empA: { id: string; departmentId: string };
let empB: { id: string; departmentId: string };
let evaluatorId: string;
let approverId: string;

beforeAll(async () => {
  empA = await makeEmployee(db);
  empB = await makeEmployee(db);
  const evaluator = await makeUser(db);
  const approver = await makeUser(db);
  evaluatorId = evaluator.id;
  approverId = approver.id;
  const period = await makePeriod(db);
  const { version } = await makeDraftTemplate(db);
  await db.evaluationAssignment.create({
    data: {
      periodId: period.id,
      employeeId: empA.id,
      evaluatorUserId: evaluatorId,
      approverUserId: approverId,
      templateVersionId: version.id,
      dueDate: new Date('2026-12-15'),
    },
  });
});
afterAll(async () => {
  await db.$disconnect();
});

const visible = async (ctx: ReturnType<typeof ctxFor>) =>
  (
    await db.employee.findMany({
      where: { AND: [employeeScopeWhere(ctx), { id: { in: [empA.id, empB.id] } }] },
      select: { id: true },
    })
  ).map((e) => e.id);

describe('employeeScopeWhere', () => {
  it('ALL sees everyone', async () => {
    expect((await visible(ctxFor([], { dataScope: 'ALL' }))).sort()).toEqual(
      [empA.id, empB.id].sort(),
    );
  });

  it('DEPARTMENTS sees only listed departments', async () => {
    expect(
      await visible(ctxFor([], { dataScope: 'DEPARTMENTS', departmentIds: [empA.departmentId] })),
    ).toEqual([empA.id]);
  });

  it('ASSIGNED sees employees the user evaluates or approves', async () => {
    expect(await visible(ctxFor([], { dataScope: 'ASSIGNED', userId: evaluatorId }))).toEqual([
      empA.id,
    ]);
    expect(await visible(ctxFor([], { dataScope: 'ASSIGNED', userId: approverId }))).toEqual([
      empA.id,
    ]);
    expect(
      await visible(
        ctxFor([], { dataScope: 'ASSIGNED', userId: '00000000-0000-7000-8000-000000000999' }),
      ),
    ).toEqual([]);
  });

  it('system.all sees everyone regardless of data scope', async () => {
    expect((await visible(ctxFor(['system.all'], { dataScope: 'ASSIGNED' }))).sort()).toEqual(
      [empA.id, empB.id].sort(),
    );
  });
});

describe('assertEmployeeInScope', () => {
  it('passes inside scope and hides outside or malformed ids as NOT_FOUND', async () => {
    const ctx = ctxFor([], { dataScope: 'DEPARTMENTS', departmentIds: [empA.departmentId] });
    await expect(assertEmployeeInScope(db, ctx, empA.id)).resolves.toBeUndefined();
    await expect(assertEmployeeInScope(db, ctx, empB.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(assertEmployeeInScope(db, ctx, 'abc')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});
