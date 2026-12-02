import type { Prisma } from '@/generated/prisma/client';
import { AppError } from '@/lib/errors';
import { SUPER_PERMISSION, type AuthContext } from './policy';

/** Permissions that let their holder change who can do what. */
export const ADMIN_PERMISSIONS = [
  SUPER_PERMISSION,
  'role.manage',
  'user.create',
  'user.edit',
  'user.delete',
  'settings.edit',
] as const;

/**
 * Delegated administrators may hand out ordinary permissions, but never an administration
 * permission they do not hold themselves — and only a super admin can grant `system.all`.
 */
export function assertCanGrant(actor: AuthContext, permissionCodes: Iterable<string>): void {
  if (actor.permissions.has(SUPER_PERMISSION)) return;
  for (const code of permissionCodes) {
    if ((ADMIN_PERMISSIONS as readonly string[]).includes(code) && !actor.permissions.has(code)) {
      throw new AppError('FORBIDDEN', 'ไม่สามารถมอบสิทธิ์ที่สูงกว่าสิทธิ์ของตนเองได้');
    }
  }
}

export function assertSuperAdminActor(actor: AuthContext): void {
  if (!actor.permissions.has(SUPER_PERMISSION)) {
    throw new AppError('FORBIDDEN', 'เฉพาะ Super Admin เท่านั้นที่ทำรายการนี้ได้');
  }
}

export async function permissionCodesOfRoles(
  tx: Prisma.TransactionClient,
  roleIds: string[],
): Promise<string[]> {
  const rows = await tx.rolePermission.findMany({
    where: { roleId: { in: roleIds } },
    select: { permission: { select: { code: true } } },
  });
  return [...new Set(rows.map((r) => r.permission.code))];
}

/** Serialises every transaction that may shrink the set of super admins (prevents write skew). */
export async function lockSuperAdminInvariant(tx: Prisma.TransactionClient): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('super-admin-invariant'))`;
}
