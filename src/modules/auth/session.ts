import 'server-only';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { prisma } from '@/lib/db';
import { can, type AuthContext } from '@/modules/rbac/policy';
import { getSetting } from '@/modules/settings/service';
import { loadAuthContext } from './context';
import { authOptions } from './options';
import { isSessionValid } from './session-validity';

/** Data Access Layer entry point: the current user, freshly loaded and validated. */
export const getSessionUser = cache(async (): Promise<AuthContext | null> => {
  const session = await getServerSession(authOptions);
  if (!session?.uid || typeof session.sv !== 'number' || typeof session.lit !== 'number')
    return null;
  const loaded = await loadAuthContext(prisma, session.uid);
  if (!loaded) return null;
  const sessionHours = await getSetting(prisma, 'auth.sessionHours');
  const nowSec = Math.floor(Date.now() / 1000);
  if (!isSessionValid({ sv: session.sv, iat: session.lit }, loaded, sessionHours, nowSec))
    return null;
  return {
    userId: loaded.userId,
    username: loaded.username,
    displayName: loaded.displayName,
    employeeId: loaded.employeeId,
    dataScope: loaded.dataScope,
    departmentIds: loaded.departmentIds,
    permissions: loaded.permissions,
    roleCodes: loaded.roleCodes,
    mustChangePassword: loaded.mustChangePassword,
  };
});

/** For Server Components: redirects instead of rendering anything the user may not see. */
export async function requirePageUser(permission?: string): Promise<AuthContext> {
  const ctx = await getSessionUser();
  if (!ctx) redirect('/login');
  if (ctx.mustChangePassword) redirect('/change-password');
  if (permission && !can(ctx, permission)) redirect('/forbidden');
  return ctx;
}
