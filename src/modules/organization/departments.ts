import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { AppError, assertUuid, parseInput } from '@/lib/errors';
import { optionalText, paginationSchema } from '@/lib/list-query';
import type { DbClient } from '@/lib/prisma-client';
import { writeAudit } from '@/modules/audit/service';
import { can, SUPER_PERMISSION, type AuthContext } from '@/modules/rbac/policy';

type Tx = Prisma.TransactionClient;

export const orgCode = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .pipe(
    z.string().regex(/^[A-Z0-9][A-Z0-9_-]{0,29}$/, 'รหัสใช้ได้เฉพาะ A-Z, 0-9, - และ _ ไม่เกิน 30 ตัว'),
  );

const departmentFields = {
  name: z.string().trim().min(1).max(200),
  sortOrder: z.coerce.number().int().min(0).max(9999).optional(),
  defaultApproverUserId: z.uuid().nullish(),
};
export const departmentInput = z.object({ code: orgCode, ...departmentFields });
export const departmentUpdate = z.object({
  version: z.number().int().positive(),
  code: orgCode.optional(),
  name: departmentFields.name.optional(),
  sortOrder: departmentFields.sortOrder,
  defaultApproverUserId: departmentFields.defaultApproverUserId,
  isActive: z.boolean().optional(),
});
export const listDepartmentsQuery = paginationSchema.extend({
  search: optionalText,
  active: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export interface DepartmentItem {
  id: string;
  code: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  defaultApproverUserId: string | null;
  defaultApproverName: string | null;
  employeeCount: number;
  positionCount: number;
  version: number;
}

const select = {
  id: true,
  code: true,
  name: true,
  sortOrder: true,
  isActive: true,
  version: true,
  defaultApprover: { select: { id: true, displayName: true } },
  _count: { select: { employees: true, positions: true } },
} satisfies Prisma.DepartmentSelect;

function toItem(d: Prisma.DepartmentGetPayload<{ select: typeof select }>): DepartmentItem {
  return {
    id: d.id,
    code: d.code,
    name: d.name,
    sortOrder: d.sortOrder,
    isActive: d.isActive,
    defaultApproverUserId: d.defaultApprover?.id ?? null,
    defaultApproverName: d.defaultApprover?.displayName ?? null,
    employeeCount: d._count.employees,
    positionCount: d._count.positions,
    version: d.version,
  };
}

export async function listDepartments(db: DbClient, raw: unknown) {
  const q = parseInput(listDepartmentsQuery, raw);
  const where: Prisma.DepartmentWhereInput = {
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
    db.department.findMany({
      where,
      select,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
    db.department.count({ where }),
  ]);
  return { items: rows.map(toItem), total };
}

export async function getDepartment(db: DbClient | Tx, id: string): Promise<DepartmentItem> {
  assertUuid(id);
  const d = await db.department.findUnique({ where: { id }, select });
  if (!d) throw new AppError('NOT_FOUND');
  return toItem(d);
}

/** Users who can approve evaluations (Design D-03 default approver). */
export const approverWhere = {
  isActive: true,
  roles: {
    some: {
      role: {
        permissions: {
          some: { permission: { code: { in: ['evaluation.approve', SUPER_PERMISSION] } } },
        },
      },
    },
  },
} satisfies Prisma.UserWhereInput;

async function assertApprover(tx: Tx, userId: string | null | undefined) {
  if (!userId) return;
  const ok = await tx.user.count({ where: { id: userId, ...approverWhere } });
  if (!ok) throw new AppError('VALIDATION', 'ผู้อนุมัติเริ่มต้นต้องเป็นผู้ใช้ที่มีสิทธิ์อนุมัติผลประเมิน');
}

async function assertCodeFree(tx: Tx, code: string, exceptId?: string) {
  const found = await tx.department.findUnique({ where: { code } });
  if (found && found.id !== exceptId) throw new AppError('CONFLICT', 'รหัสแผนกนี้ถูกใช้แล้ว');
}

export async function createDepartment(db: DbClient, actor: AuthContext, raw: unknown) {
  const input = parseInput(departmentInput, raw);
  return db.$transaction(async (tx) => {
    await assertCodeFree(tx, input.code);
    await assertApprover(tx, input.defaultApproverUserId);
    const d = await tx.department.create({
      data: {
        code: input.code,
        name: input.name,
        sortOrder: input.sortOrder ?? 0,
        defaultApproverUserId: input.defaultApproverUserId ?? null,
        createdById: actor.userId,
        updatedById: actor.userId,
      },
      select: { id: true },
    });
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'DEPARTMENT_CREATE',
      module: 'department',
      recordId: d.id,
      newValue: await getDepartment(tx, d.id),
    });
    return d;
  });
}

export async function updateDepartment(db: DbClient, actor: AuthContext, id: string, raw: unknown) {
  const input = parseInput(departmentUpdate, raw);
  await db.$transaction(async (tx) => {
    const before = await getDepartment(tx, id);
    if (before.version !== input.version) throw new AppError('VERSION_CONFLICT');
    if (input.code && input.code !== before.code) await assertCodeFree(tx, input.code, id);
    if (input.defaultApproverUserId !== undefined)
      await assertApprover(tx, input.defaultApproverUserId);
    const activeChanged = input.isActive !== undefined && input.isActive !== before.isActive;
    if (activeChanged && !can(actor, 'department.delete')) throw new AppError('FORBIDDEN');
    if (activeChanged && input.isActive === false) {
      const active = await tx.employee.count({ where: { departmentId: id, status: 'ACTIVE' } });
      if (active > 0) throw new AppError('CONFLICT', 'ยังมีพนักงานที่ใช้งานอยู่ในแผนกนี้ กรุณาย้ายพนักงานก่อน');
    }
    const updated = await tx.department.updateMany({
      where: { id, version: input.version },
      data: {
        code: input.code,
        name: input.name,
        sortOrder: input.sortOrder,
        defaultApproverUserId: input.defaultApproverUserId,
        isActive: input.isActive,
        version: { increment: 1 },
        updatedById: actor.userId,
      },
    });
    if (updated.count === 0) throw new AppError('VERSION_CONFLICT');
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'DEPARTMENT_UPDATE',
      module: 'department',
      recordId: id,
      previousValue: before,
      newValue: await getDepartment(tx, id),
    });
  });
}

export async function deleteDepartment(db: DbClient, actor: AuthContext, id: string) {
  await db.$transaction(async (tx) => {
    const before = await getDepartment(tx, id);
    const refs = await tx.department.findUniqueOrThrow({
      where: { id },
      select: {
        _count: {
          select: {
            employees: true,
            positions: true,
            userScopes: true,
            questions: true,
            templates: true,
            periodRules: true,
          },
        },
      },
    });
    const snapshots = await tx.evaluation.count({ where: { departmentId: id } });
    if (snapshots > 0 || Object.values(refs._count).some((n) => n > 0)) {
      throw new AppError('CONFLICT', 'แผนกนี้ถูกใช้งานอยู่ ไม่สามารถลบได้ กรุณาปิดใช้งานแทน');
    }
    await tx.department.delete({ where: { id } });
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'DEPARTMENT_DELETE',
      module: 'department',
      recordId: id,
      previousValue: before,
    });
  });
}
