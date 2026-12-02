import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createDepartment,
  deleteDepartment,
  listDepartments,
  updateDepartment,
} from '@/modules/organization/departments';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { ensureRoles, makeActor, makeEmployee, next, testDb } from '../helpers';

const getSessionUser = vi.fn<() => Promise<AuthContext | null>>();
vi.mock('@/modules/auth/session', () => ({ getSessionUser: () => getSessionUser() }));
vi.mock('@/lib/db', async () => {
  const { createPrismaClient } = await import('@/lib/prisma-client');
  return { prisma: createPrismaClient(process.env.DATABASE_URL) };
});
const route = await import('@/app/api/v1/departments/route');

const db = testDb();
const APP = 'http://localhost:3000';
let hr: AuthContext;
let supervisor: AuthContext;
let roles: Record<string, string>;
const code = () =>
  `D${next()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')}`.slice(0, 20);

beforeAll(async () => {
  roles = await ensureRoles(db);
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
  supervisor = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'SUPERVISOR')!.permissions);
});
beforeEach(() => {
  process.env.APP_URL = APP;
});
afterAll(async () => {
  await db.$disconnect();
});

describe('departments service', () => {
  it('upper-cases the code and rejects duplicates', async () => {
    const c = code();
    const { id } = await createDepartment(db, hr, {
      code: ` ${c.toLowerCase()} `,
      name: 'Quality',
    });
    expect((await db.department.findUniqueOrThrow({ where: { id } })).code).toBe(c);
    await expect(createDepartment(db, hr, { code: c, name: 'Again' })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });

  it('requires the default approver to be able to approve', async () => {
    const plain = await db.user.create({
      data: { username: `p.${next()}`, displayName: 'P', passwordHash: 'x' },
    });
    await expect(
      createDepartment(db, hr, { code: code(), name: 'X', defaultApproverUserId: plain.id }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    const approver = await db.user.create({
      data: {
        username: `a.${next()}`,
        displayName: 'A',
        passwordHash: 'x',
        roles: { create: [{ roleId: roles.APPROVER! }] },
      },
    });
    await expect(
      createDepartment(db, hr, { code: code(), name: 'Y', defaultApproverUserId: approver.id }),
    ).resolves.toHaveProperty('id');
  });

  it('refuses to deactivate or delete a department that still has active employees', async () => {
    const emp = await makeEmployee(db);
    const dept = await db.department.findUniqueOrThrow({ where: { id: emp.departmentId } });
    await expect(
      updateDepartment(db, hr, dept.id, { version: dept.version, isActive: false }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(deleteDepartment(db, hr, dept.id)).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('cannot delete a department that evaluation snapshots still reference', async () => {
    const { id } = await createDepartment(db, hr, { code: code(), name: 'Historic' });
    const emp = await makeEmployee(db);
    const period = await db.evaluationPeriod.create({
      data: {
        code: `PER${next()}`,
        name: 'P',
        year: 2026,
        performanceStart: new Date('2026-01-01'),
        performanceEnd: new Date('2026-12-31'),
        openDate: new Date('2026-12-01'),
        dueDate: new Date('2026-12-15'),
        approvalDueDate: new Date('2026-12-31'),
      },
    });
    const tpl = await db.evaluationTemplate.create({ data: { code: `T${next()}`, name: 'T' } });
    const ver = await db.templateVersion.create({
      data: { templateId: tpl.id, versionNo: 1, name: 'T' },
    });
    const evaluator = await db.user.create({
      data: { username: `ev.${next()}`, displayName: 'E', passwordHash: 'x' },
    });
    const asg = await db.evaluationAssignment.create({
      data: {
        periodId: period.id,
        employeeId: emp.id,
        evaluatorUserId: evaluator.id,
        templateVersionId: ver.id,
        dueDate: new Date('2026-12-15'),
      },
    });
    await db.evaluation.create({
      data: {
        assignmentId: asg.id,
        employeeCode: 'X',
        employeeName: 'X',
        departmentId: id,
        departmentName: 'Historic',
        positionId: emp.positionId,
        positionName: 'P',
        evaluatorName: 'E',
        templateName: 'T',
        templateVersionNo: 1,
      },
    });
    await expect(deleteDepartment(db, hr, id)).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('deletes an unused department and audits it', async () => {
    const { id } = await createDepartment(db, hr, { code: code(), name: 'Temp' });
    await deleteDepartment(db, hr, id);
    expect(await db.department.findUnique({ where: { id } })).toBeNull();
    expect(await db.auditLog.count({ where: { recordId: id, action: 'DEPARTMENT_DELETE' } })).toBe(
      1,
    );
  });

  it('rejects a stale version', async () => {
    const { id } = await createDepartment(db, hr, { code: code(), name: 'V' });
    await updateDepartment(db, hr, id, { version: 1, name: 'V2' });
    await expect(updateDepartment(db, hr, id, { version: 1, name: 'V3' })).rejects.toMatchObject({
      code: 'VERSION_CONFLICT',
    });
  });

  it('lists in sort order with employee counts', async () => {
    const tag = next();
    const second = await createDepartment(db, hr, {
      code: code(),
      name: `Sort ${tag} B`,
      sortOrder: 2,
    });
    const first = await createDepartment(db, hr, {
      code: code(),
      name: `Sort ${tag} A`,
      sortOrder: 1,
    });
    const { items, total } = await listDepartments(db, {
      page: 1,
      pageSize: 10,
      search: `Sort ${tag}`,
    });
    expect(total).toBe(2);
    expect(items.map((d) => d.id)).toEqual([first.id, second.id]);
    expect(items[0]!.employeeCount).toBe(0);
  });

  it('a malformed id is NOT_FOUND', async () => {
    await expect(deleteDepartment(db, hr, 'abc')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('departments API', () => {
  it('403 for a supervisor', async () => {
    getSessionUser.mockResolvedValue(supervisor);
    expect(
      (await route.GET(new Request(`${APP}/api/v1/departments`), { params: Promise.resolve({}) }))
        .status,
    ).toBe(403);
  });

  it('201 for HR', async () => {
    getSessionUser.mockResolvedValue(hr);
    const res = await route.POST(
      new Request(`${APP}/api/v1/departments`, {
        method: 'POST',
        headers: { origin: APP },
        body: JSON.stringify({ code: code(), name: 'From API' }),
      }),
      { params: Promise.resolve({}) },
    );
    expect(res.status).toBe(201);
  });
});
