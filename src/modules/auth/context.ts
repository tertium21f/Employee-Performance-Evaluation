import type { DbClient } from '@/lib/prisma-client';
import type { AuthContext } from '@/modules/rbac/policy';

export type LoadedAuthContext = AuthContext & { isActive: boolean; sessionVersion: number };

/** Loads identity, permissions (union of roles) and data scope in one query. */
export async function loadAuthContext(
  db: DbClient,
  userId: string,
): Promise<LoadedAuthContext | null> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      username: true,
      displayName: true,
      employeeId: true,
      dataScope: true,
      isActive: true,
      sessionVersion: true,
      mustChangePassword: true,
      departmentScopes: { select: { departmentId: true } },
      roles: {
        select: {
          role: {
            select: {
              code: true,
              permissions: { select: { permission: { select: { code: true } } } },
            },
          },
        },
      },
    },
  });
  if (!user) return null;
  return {
    userId: user.id,
    username: user.username,
    displayName: user.displayName,
    employeeId: user.employeeId,
    dataScope: user.dataScope,
    departmentIds: user.departmentScopes.map((d) => d.departmentId),
    permissions: new Set(
      user.roles.flatMap((r) => r.role.permissions.map((p) => p.permission.code)),
    ),
    roleCodes: user.roles.map((r) => r.role.code),
    mustChangePassword: user.mustChangePassword,
    isActive: user.isActive,
    sessionVersion: user.sessionVersion,
  };
}
