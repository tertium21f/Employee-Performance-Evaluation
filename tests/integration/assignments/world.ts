import type { DbClient } from '@/lib/prisma-client';
import { createPeriod } from '@/modules/periods/periods';
import { replaceRules } from '@/modules/periods/setup';
import type { AuthContext } from '@/modules/rbac/policy';
import { ensureRoles, makePublishedTemplate, next, uniqueCode } from '../helpers';

/**
 * A department with a supervisor employee (linked to an active SUPERVISOR user), a default approver
 * (APPROVER user), subordinates reporting to the supervisor, a published template and a general rule.
 */
export async function makeWorld(db: DbClient, hr: AuthContext, o: { subordinates?: number } = {}) {
  const roles = await ensureRoles(db);
  const dept = await db.department.create({ data: { code: uniqueCode('D'), name: 'Warehouse' } });
  const pos = await db.position.create({
    data: { code: uniqueCode('P'), name: 'Picker', departmentId: dept.id },
  });
  const employee = (first: string) =>
    db.employee.create({
      data: {
        employeeCode: `E${next()}`,
        firstName: first,
        lastName: 'ทดสอบ',
        departmentId: dept.id,
        positionId: pos.id,
        startDate: new Date('2024-01-01'),
      },
    });
  const user = async (displayName: string, role: string, employeeId?: string) =>
    db.user.create({
      data: {
        username: `u${next()}`,
        displayName,
        passwordHash: 'x',
        employeeId,
        roles: { create: [{ roleId: roles[role]! }] },
      },
    });
  const supEmployee = await employee('หัวหน้า');
  const supervisor = await user('หัวหน้าคลัง', 'SUPERVISOR', supEmployee.id);
  const approver = await user('ผู้อนุมัติ', 'APPROVER');
  await db.department.update({
    where: { id: dept.id },
    data: { defaultApproverUserId: approver.id },
  });
  const staff = [];
  for (let i = 0; i < (o.subordinates ?? 1); i++) {
    const e = await employee(`พนักงาน${i + 1}`);
    await db.employeeSupervisor.create({
      data: { employeeId: e.id, supervisorEmployeeId: supEmployee.id, isPrimary: true },
    });
    staff.push(e);
  }
  const tpl = await makePublishedTemplate(db);
  const { id: periodId } = await createPeriod(db, hr, {
    code: uniqueCode('PW'),
    name: 'Annual 2026',
    year: 2026,
    performanceStart: '2026-01-01',
    performanceEnd: '2026-12-31',
    openDate: '2026-12-01',
    dueDate: '2026-12-15',
    approvalDueDate: '2026-12-31',
  });
  await replaceRules(db, hr, periodId, {
    version: 1,
    rules: [{ templateVersionId: tpl.version.id }],
  });
  return { dept, pos, employee, user, supEmployee, supervisor, approver, staff, tpl, periodId };
}
