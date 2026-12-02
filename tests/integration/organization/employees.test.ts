import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDepartment } from '@/modules/organization/departments';
import {
  createEmployee,
  deleteEmployee,
  getEmployee,
  listEmployees,
  updateEmployee,
} from '@/modules/organization/employees';
import { createPosition } from '@/modules/organization/positions';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import {
  ensureRoles,
  makeActor,
  makeDraftTemplate,
  makePeriod,
  makeUser,
  next,
  testDb,
} from '../helpers';

const db = testDb();
let hr: AuthContext;
let deptA: string;
let deptB: string;
let posA: string;
let posB: string;
let posAll: string;
const code = (p: string) =>
  `${p}${next()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')}`.slice(0, 25);

beforeAll(async () => {
  await ensureRoles(db);
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
  deptA = (await createDepartment(db, hr, { code: code('DA'), name: 'Warehouse' })).id;
  deptB = (await createDepartment(db, hr, { code: code('DB'), name: 'Delivery' })).id;
  posA = (await createPosition(db, hr, { code: code('PA'), name: 'Picker', departmentId: deptA }))
    .id;
  posB = (await createPosition(db, hr, { code: code('PB'), name: 'Driver', departmentId: deptB }))
    .id;
  posAll = (await createPosition(db, hr, { code: code('PX'), name: 'Clerk', departmentId: null }))
    .id;
});
afterAll(async () => {
  await db.$disconnect();
});

const input = (o: Record<string, unknown> = {}) => ({
  employeeCode: code('E-'),
  firstName: 'สมชาย',
  lastName: 'ใจดี',
  departmentId: deptA,
  positionId: posA,
  startDate: '2024-01-15',
  status: 'ACTIVE',
  ...o,
});

describe('employee service', () => {
  it('trims the code and rejects duplicates', async () => {
    const c = code('E-');
    const { id } = await createEmployee(db, hr, input({ employeeCode: `  ${c} ` }));
    expect((await getEmployee(db, hr, id)).employeeCode).toBe(c);
    await expect(createEmployee(db, hr, input({ employeeCode: c }))).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });

  it('requires the position to belong to the department (or be company-wide)', async () => {
    await expect(createEmployee(db, hr, input({ positionId: posB }))).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    await expect(createEmployee(db, hr, input({ positionId: posAll }))).resolves.toHaveProperty(
      'id',
    );
  });

  it('validates dates and resigned status', async () => {
    await expect(
      createEmployee(db, hr, input({ startDate: '2024-05-01', endDate: '2024-04-30' })),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(createEmployee(db, hr, input({ status: 'RESIGNED' }))).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    await expect(
      createEmployee(db, hr, input({ status: 'RESIGNED', endDate: '2024-06-30' })),
    ).resolves.toHaveProperty('id');
  });

  it('enforces department scope for create and read', async () => {
    const scoped = await makeActor(db, ['employee.view', 'employee.create', 'employee.edit']);
    const deptOnly = { ...scoped, dataScope: 'DEPARTMENTS' as const, departmentIds: [deptA] };
    await expect(
      createEmployee(db, deptOnly, input({ departmentId: deptB, positionId: posB })),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const other = await createEmployee(db, hr, input({ departmentId: deptB, positionId: posB }));
    await expect(getEmployee(db, deptOnly, other.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const mine = await createEmployee(db, deptOnly, input());
    const v = (await getEmployee(db, deptOnly, mine.id)).version;
    await expect(
      updateEmployee(db, deptOnly, mine.id, { version: v, departmentId: deptB, positionId: posB }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('moving an employee does not change past evaluation snapshots', async () => {
    const { id } = await createEmployee(db, hr, input());
    const period = await makePeriod(db);
    const evaluator = await makeUser(db);
    const { version } = await makeDraftTemplate(db);
    const assignment = await db.evaluationAssignment.create({
      data: {
        periodId: period.id,
        employeeId: id,
        evaluatorUserId: evaluator.id,
        templateVersionId: version.id,
        dueDate: new Date('2026-12-15'),
      },
    });
    const evaluation = await db.evaluation.create({
      data: {
        assignmentId: assignment.id,
        employeeCode: 'X',
        employeeName: 'สมชาย ใจดี',
        departmentId: deptA,
        departmentName: 'Warehouse',
        positionId: posA,
        positionName: 'Picker',
        evaluatorName: 'Sup',
        templateName: 'T',
        templateVersionNo: 1,
      },
    });
    const v = (await getEmployee(db, hr, id)).version;
    await updateEmployee(db, hr, id, { version: v, departmentId: deptB, positionId: posB });
    const after = await db.evaluation.findUniqueOrThrow({ where: { id: evaluation.id } });
    expect(after).toMatchObject({
      departmentName: 'Warehouse',
      positionName: 'Picker',
      departmentId: deptA,
    });
    await expect(deleteEmployee(db, hr, id)).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('deletes an unreferenced employee and audits it', async () => {
    const { id } = await createEmployee(db, hr, input());
    await deleteEmployee(db, hr, id);
    expect(await db.employee.findUnique({ where: { id } })).toBeNull();
    expect(await db.auditLog.count({ where: { recordId: id, action: 'EMPLOYEE_DELETE' } })).toBe(1);
  });

  it('cannot delete an employee linked to a user account', async () => {
    const { id } = await createEmployee(db, hr, input());
    await db.user.create({
      data: { username: `link.${next()}`, displayName: 'L', passwordHash: 'x', employeeId: id },
    });
    await expect(deleteEmployee(db, hr, id)).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('searches Thai names partially', async () => {
    const tag = next();
    await createEmployee(db, hr, input({ firstName: `สมชาย${tag}` }));
    const { items } = await listEmployees(db, hr, { search: `มชาย${tag}` });
    expect(items).toHaveLength(1);
    expect(items[0]!.department.name).toBe('Warehouse');
  });

  it('rejects a stale version', async () => {
    const { id } = await createEmployee(db, hr, input());
    await updateEmployee(db, hr, id, { version: 1, nickname: 'ชาย' });
    await expect(updateEmployee(db, hr, id, { version: 1, nickname: 'x' })).rejects.toMatchObject({
      code: 'VERSION_CONFLICT',
    });
  });

  it('a non-active employee left in a deactivated department can still be edited, but not reactivated', async () => {
    const d = (await createDepartment(db, hr, { code: code('DZ'), name: 'Closing' })).id;
    const p = (
      await createPosition(db, hr, { code: code('PZ'), name: 'Old role', departmentId: d })
    ).id;
    const { id } = await createEmployee(
      db,
      hr,
      input({ departmentId: d, positionId: p, status: 'RESIGNED', endDate: '2024-06-30' }),
    );
    await db.department.update({ where: { id: d }, data: { isActive: false } });
    await db.position.update({ where: { id: p }, data: { isActive: false } });
    const v = (await getEmployee(db, hr, id)).version;
    await expect(
      updateEmployee(db, hr, id, { version: v, remarks: 'แก้หมายเหตุ' }),
    ).resolves.toBeUndefined();
    await expect(
      updateEmployee(db, hr, id, { version: v + 1, status: 'ACTIVE', endDate: null }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('editing or deleting an employee of another department is NOT_FOUND for a scoped user', async () => {
    const scoped = await makeActor(db, ['employee.view', 'employee.edit', 'employee.delete']);
    const deptOnly = { ...scoped, dataScope: 'DEPARTMENTS' as const, departmentIds: [deptA] };
    const other = await createEmployee(db, hr, input({ departmentId: deptB, positionId: posB }));
    await expect(
      updateEmployee(db, deptOnly, other.id, { version: 1, nickname: 'x' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(deleteEmployee(db, deptOnly, other.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});
