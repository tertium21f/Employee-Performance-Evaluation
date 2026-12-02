import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addAdditionalSupervisor,
  endSupervision,
  setPrimarySupervisor,
  supervisorHistory,
} from '@/modules/organization/supervisors';
import type { AuthContext } from '@/modules/rbac/policy';
import { makeActor, makeEmployee, testDb } from '../helpers';

const db = testDb();
let hr: AuthContext;

beforeAll(async () => {
  hr = await makeActor(db, ['employee.view', 'employee.edit']);
});
afterAll(async () => {
  await db.$disconnect();
});

const activePrimaries = (employeeId: string) =>
  db.employeeSupervisor.count({ where: { employeeId, isPrimary: true, effectiveTo: null } });

describe('supervisor relationships', () => {
  it('changing the primary supervisor keeps history', async () => {
    const [e, a, b] = [await makeEmployee(db), await makeEmployee(db), await makeEmployee(db)];
    await setPrimarySupervisor(db, hr, e.id, a.id);
    await setPrimarySupervisor(db, hr, e.id, b.id, 'ย้ายทีม');
    const history = await supervisorHistory(db, hr, e.id);
    expect(history).toHaveLength(2);
    expect(history[0]).toMatchObject({
      isPrimary: true,
      effectiveTo: null,
      supervisor: { id: b.id },
    });
    expect(history[1]!.effectiveTo).not.toBeNull();
    expect(await activePrimaries(e.id)).toBe(1);
    expect(
      await db.auditLog.count({ where: { recordId: e.id, action: 'SUPERVISOR_ASSIGN' } }),
    ).toBe(2);
  });

  it('cannot supervise yourself', async () => {
    const e = await makeEmployee(db);
    await expect(setPrimarySupervisor(db, hr, e.id, e.id)).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });

  it('rejects a direct cycle', async () => {
    const [a, b] = [await makeEmployee(db), await makeEmployee(db)];
    await setPrimarySupervisor(db, hr, b.id, a.id); // A supervises B
    await expect(setPrimarySupervisor(db, hr, a.id, b.id)).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });

  it('rejects an indirect cycle', async () => {
    const [a, b, c] = [await makeEmployee(db), await makeEmployee(db), await makeEmployee(db)];
    await setPrimarySupervisor(db, hr, b.id, a.id); // A → B
    await setPrimarySupervisor(db, hr, c.id, b.id); // B → C
    await expect(setPrimarySupervisor(db, hr, a.id, c.id)).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });

  it('requires an active supervisor', async () => {
    const [e, s] = [await makeEmployee(db), await makeEmployee(db)];
    await db.employee.update({
      where: { id: s.id },
      data: { status: 'RESIGNED', endDate: new Date('2024-06-30') },
    });
    await expect(setPrimarySupervisor(db, hr, e.id, s.id)).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });

  it('additional supervisors cannot be duplicated and can be ended', async () => {
    const [e, s] = [await makeEmployee(db), await makeEmployee(db)];
    await addAdditionalSupervisor(db, hr, e.id, s.id);
    await expect(addAdditionalSupervisor(db, hr, e.id, s.id)).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    const link = (await supervisorHistory(db, hr, e.id))[0]!;
    await endSupervision(db, hr, link.id, 'จบโครงการ');
    expect((await supervisorHistory(db, hr, e.id))[0]!.effectiveTo).not.toBeNull();
    expect(await db.auditLog.count({ where: { recordId: e.id, action: 'SUPERVISOR_END' } })).toBe(
      1,
    );
  });

  it('null clears the primary supervisor', async () => {
    const [e, s] = [await makeEmployee(db), await makeEmployee(db)];
    await setPrimarySupervisor(db, hr, e.id, s.id);
    await setPrimarySupervisor(db, hr, e.id, null);
    expect(await activePrimaries(e.id)).toBe(0);
  });

  it('both people must be inside the user data scope', async () => {
    const [e, s] = [await makeEmployee(db), await makeEmployee(db)];
    const scoped = { ...hr, dataScope: 'DEPARTMENTS' as const, departmentIds: [e.departmentId] };
    await expect(setPrimarySupervisor(db, scoped, e.id, s.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('making an additional supervisor primary ends the additional link (no duplicates)', async () => {
    const [e, s] = [await makeEmployee(db), await makeEmployee(db)];
    await addAdditionalSupervisor(db, hr, e.id, s.id);
    await setPrimarySupervisor(db, hr, e.id, s.id);
    expect(
      await db.employeeSupervisor.count({ where: { employeeId: e.id, effectiveTo: null } }),
    ).toBe(1);
    expect(await activePrimaries(e.id)).toBe(1);
  });

  it('concurrent opposite assignments cannot create a cycle', async () => {
    const [a, b] = [await makeEmployee(db), await makeEmployee(db)];
    await Promise.allSettled([
      setPrimarySupervisor(db, hr, a.id, b.id),
      setPrimarySupervisor(db, hr, b.id, a.id),
    ]);
    const links = await db.employeeSupervisor.count({
      where: { effectiveTo: null, isPrimary: true, employeeId: { in: [a.id, b.id] } },
    });
    expect(links).toBe(1);
  });
});
