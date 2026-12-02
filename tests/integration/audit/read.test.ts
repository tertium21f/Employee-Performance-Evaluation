import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '@/modules/rbac/policy';
import { auditOptions, listAuditLogs } from '@/modules/audit/read';
import { ctxFor, makeActor, testDb, uniqueCode } from '../helpers';

const getSessionUser = vi.fn<() => Promise<AuthContext | null>>();
vi.mock('@/modules/auth/session', () => ({ getSessionUser: () => getSessionUser() }));
vi.mock('@/lib/db', async () => {
  const { createPrismaClient } = await import('@/lib/prisma-client');
  return { prisma: createPrismaClient(process.env.DATABASE_URL) };
});
const route = await import('@/app/api/v1/audit-logs/route');
const optionsRoute = await import('@/app/api/v1/audit-logs/options/route');

const APP = 'http://localhost:3000';
const db = testDb();
const none = { params: Promise.resolve({}) };
let a: AuthContext;
let b: AuthContext;
let mod: string;

beforeAll(async () => {
  a = await makeActor(db, []);
  b = await makeActor(db, []);
  mod = uniqueCode('mod').toLowerCase();
  await db.auditLog.createMany({
    data: [
      {
        userId: a.userId,
        action: 'X_CREATE',
        module: mod,
        recordId: 'r1',
        newValue: { n: 1 },
        createdAt: new Date('2026-11-30T16:59:00Z'),
      },
      {
        userId: b.userId,
        action: 'X_UPDATE',
        module: mod,
        recordId: 'r1',
        previousValue: { n: 1 },
        newValue: { n: 2 },
        reason: 'แก้',
        createdAt: new Date('2026-11-30T17:00:00Z'),
      },
      {
        userId: a.userId,
        action: 'X_UPDATE',
        module: `${mod}-other`,
        recordId: 'r2',
        createdAt: new Date('2026-12-01T05:00:00Z'),
      },
    ],
  });
});
beforeEach(() => {
  process.env.APP_URL = APP;
});
afterAll(async () => {
  await db.$disconnect();
});

describe('listAuditLogs', () => {
  it('filters by user, module, action and record id; newest first; ids are strings', async () => {
    const r = await listAuditLogs(db, { module: mod });
    expect(r.total).toBe(2);
    expect(r.items.map((i) => i.action)).toEqual(['X_UPDATE', 'X_CREATE']);
    expect(typeof r.items[0]!.id).toBe('string');
    expect(r.items[0]).toMatchObject({ reason: 'แก้', previousValue: { n: 1 }, newValue: { n: 2 } });
    expect(r.items[0]!.user).toMatchObject({ id: b.userId, displayName: 'Actor' });
    expect((await listAuditLogs(db, { module: mod, userId: a.userId })).total).toBe(1);
    expect((await listAuditLogs(db, { module: mod, action: 'X_CREATE' })).total).toBe(1);
    expect((await listAuditLogs(db, { recordId: 'r2', module: `${mod}-other` })).total).toBe(1);
  });

  it('reads date bounds as Bangkok days (Review Focus 5)', async () => {
    // 2026-11-30T16:59Z = 30/11 23:59 in Bangkok; 17:00Z = 01/12 00:00
    const upTo30 = await listAuditLogs(db, { module: mod, to: '2026-11-30' });
    expect(upTo30.items.map((i) => i.action)).toEqual(['X_CREATE']);
    const from1 = await listAuditLogs(db, { module: mod, from: '2026-12-01' });
    expect(from1.items.map((i) => i.action)).toEqual(['X_UPDATE']);
    await expect(listAuditLogs(db, { from: '2026-12-02', to: '2026-12-01' })).rejects.toMatchObject(
      {
        code: 'VALIDATION',
        details: { to: expect.any(Array) },
      },
    );
  });

  it('lists the modules, actions and users that exist, without loading every row (final review I4)', async () => {
    const spy = vi.spyOn(db.auditLog, 'findMany');
    const o = await auditOptions(db);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(o.modules).toContain(mod);
    expect(o.actions).toEqual(expect.arrayContaining(['X_CREATE', 'X_UPDATE']));
    expect(o.users.map((u) => u.id)).toEqual(expect.arrayContaining([a.userId, b.userId]));
  });
});

describe('audit API', () => {
  it('needs audit.view', async () => {
    getSessionUser.mockResolvedValue(ctxFor(['user.view']));
    expect((await route.GET(new Request(`${APP}/api/v1/audit-logs`), none)).status).toBe(403);
    getSessionUser.mockResolvedValue(ctxFor(['system.all']));
    const ok = await route.GET(new Request(`${APP}/api/v1/audit-logs?module=${mod}`), none);
    expect(ok.status).toBe(200);
    const body = await ok.json();
    expect(body.meta.total).toBe(2);
    expect(body.data[0].id).toEqual(expect.any(String));
    expect((await optionsRoute.GET(new Request(`${APP}/x`), none)).status).toBe(200);
  });
});
