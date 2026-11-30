import type { Prisma } from '@/generated/prisma/client';
import { AppError } from '@/lib/errors';
import { SUPER_PERMISSION } from './policy';

export const SUPER_ADMIN_ROLE = 'SUPER_ADMIN';

export const hasSuperRole = {
  roles: { some: { role: { permissions: { some: { permission: { code: SUPER_PERMISSION } } } } } },
} satisfies Prisma.UserWhereInput;

export async function isActiveSuperAdmin(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<boolean> {
  return (await tx.user.count({ where: { id: userId, isActive: true, ...hasSuperRole } })) > 0;
}

/** Throws (rolling back the surrounding transaction) if no active super admin would remain. */
export async function assertSuperAdminRemains(tx: Prisma.TransactionClient): Promise<void> {
  const count = await tx.user.count({ where: { isActive: true, ...hasSuperRole } });
  if (count === 0) throw new AppError('LAST_SUPER_ADMIN');
}
