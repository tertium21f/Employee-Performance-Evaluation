import { AppError } from '@/lib/errors';

export type DataScopeValue = 'ALL' | 'DEPARTMENTS' | 'ASSIGNED';

/** Who is calling, loaded from the database on every request (never from the JWT). */
export interface AuthContext {
  userId: string;
  username: string;
  displayName: string;
  employeeId: string | null;
  dataScope: DataScopeValue;
  departmentIds: string[];
  permissions: ReadonlySet<string>;
  roleCodes: string[];
  mustChangePassword: boolean;
}

type WithPermissions = Pick<AuthContext, 'permissions'>;

export const SUPER_PERMISSION = 'system.all';

export function can(ctx: WithPermissions, permission: string): boolean {
  return ctx.permissions.has(SUPER_PERMISSION) || ctx.permissions.has(permission);
}

export function canAny(ctx: WithPermissions, permissions: readonly string[]): boolean {
  return permissions.some((p) => can(ctx, p));
}

export function assertCan(ctx: WithPermissions, permission: string): void {
  if (!can(ctx, permission)) throw new AppError('FORBIDDEN');
}
