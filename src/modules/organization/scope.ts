import type { Prisma } from '@/generated/prisma/client';
import { AppError, assertUuid } from '@/lib/errors';
import type { DbClient } from '@/lib/prisma-client';
import { SUPER_PERMISSION, type AuthContext } from '@/modules/rbac/policy';

/** Design §6.2 data scope for employee records — every employee query goes through this. */
export function employeeScopeWhere(ctx: AuthContext): Prisma.EmployeeWhereInput {
  if (ctx.permissions.has(SUPER_PERMISSION) || ctx.dataScope === 'ALL') return {};
  if (ctx.dataScope === 'DEPARTMENTS') return { departmentId: { in: ctx.departmentIds } };
  return {
    assignments: {
      some: { OR: [{ evaluatorUserId: ctx.userId }, { approverUserId: ctx.userId }] },
    },
  };
}

/** Departments a user may place employees in (null = any). */
export function allowedDepartmentIds(ctx: AuthContext): Set<string> | null {
  if (ctx.permissions.has(SUPER_PERMISSION) || ctx.dataScope === 'ALL') return null;
  return new Set(ctx.dataScope === 'DEPARTMENTS' ? ctx.departmentIds : []);
}

export async function assertEmployeeInScope(
  db: DbClient | Prisma.TransactionClient,
  ctx: AuthContext,
  employeeId: string,
): Promise<void> {
  assertUuid(employeeId);
  const found = await db.employee.count({
    where: { AND: [{ id: employeeId }, employeeScopeWhere(ctx)] },
  });
  if (found === 0) throw new AppError('NOT_FOUND');
}
