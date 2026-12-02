import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '@/modules/rbac/policy';

const getSessionUser = vi.fn<() => Promise<AuthContext | null>>();
vi.mock('@/modules/auth/session', () => ({ getSessionUser: () => getSessionUser() }));

const { withAuth } = await import('@/lib/route');

const APP = 'http://localhost:3000';
const user = (permissions: string[], extra: Partial<AuthContext> = {}): AuthContext => ({
  userId: 'u1',
  username: 'u1',
  displayName: 'U1',
  employeeId: null,
  dataScope: 'ALL',
  departmentIds: [],
  permissions: new Set(permissions),
  roleCodes: [],
  mustChangePassword: false,
  ...extra,
});
const route = { params: Promise.resolve({ id: 'abc' }) };

beforeEach(() => {
  process.env.APP_URL = APP;
  getSessionUser.mockReset();
});
afterEach(() => vi.restoreAllMocks());

describe('withAuth', () => {
  const handler = vi.fn(async (_req: Request, ctx: AuthContext, params: { id: string }) =>
    Response.json({ who: ctx.userId, id: params.id }),
  );
  const guarded = withAuth({ permission: 'user.view' }, handler);

  it('401 without a session', async () => {
    getSessionUser.mockResolvedValue(null);
    const res = await guarded(new Request(`${APP}/x`), route);
    expect(res.status).toBe(401);
  });

  it('403 without the permission', async () => {
    getSessionUser.mockResolvedValue(user(['role.view']));
    const res = await guarded(new Request(`${APP}/x`), route);
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe('FORBIDDEN');
  });

  it('403 PASSWORD_CHANGE_REQUIRED unless the route allows it', async () => {
    getSessionUser.mockResolvedValue(user(['user.view'], { mustChangePassword: true }));
    const blocked = await guarded(new Request(`${APP}/x`), route);
    expect((await blocked.json()).error.code).toBe('PASSWORD_CHANGE_REQUIRED');
    const allowed = withAuth({ allowPasswordChange: true }, handler);
    expect((await allowed(new Request(`${APP}/x`), route)).status).toBe(200);
  });

  it('rejects a cross-site mutation before calling the handler', async () => {
    getSessionUser.mockResolvedValue(user(['user.view']));
    handler.mockClear();
    const res = await guarded(new Request(`${APP}/x`, { method: 'POST' }), route);
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe('BAD_ORIGIN');
    expect(handler).not.toHaveBeenCalled();
  });

  it('hides unexpected handler errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    getSessionUser.mockResolvedValue(user(['user.view']));
    const boom = withAuth<{ id: string }>({}, async () => {
      throw new Error('secret connection string');
    });
    const res = await boom(new Request(`${APP}/x`), route);
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain('secret');
  });

  it('passes awaited params and the context to the handler', async () => {
    getSessionUser.mockResolvedValue(user(['user.view']));
    const res = await guarded(
      new Request(`${APP}/x`, { method: 'PATCH', headers: { origin: APP } }),
      route,
    );
    expect(await res.json()).toEqual({ who: 'u1', id: 'abc' });
  });
});
