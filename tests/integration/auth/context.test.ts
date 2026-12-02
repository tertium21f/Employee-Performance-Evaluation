import { afterAll, describe, expect, it } from 'vitest';
import { loadAuthContext } from '@/modules/auth/context';
import { isSessionValid } from '@/modules/auth/session-validity';
import { getSetting } from '@/modules/settings/service';
import { next, testDb } from '../helpers';

const db = testDb();
afterAll(async () => {
  await db.$disconnect();
});

async function makeRole(permissionCodes: string[]) {
  const perms = await Promise.all(
    permissionCodes.map((code) => {
      const [module, action] = code.split('.') as [string, string];
      return db.permission.upsert({
        where: { code },
        create: { code, module, action, description: code },
        update: {},
      });
    }),
  );
  return db.role.create({
    data: {
      code: `R_${next().toUpperCase()}`,
      name: 'r',
      permissions: { create: perms.map((p) => ({ permissionId: p.id })) },
    },
  });
}

describe('loadAuthContext', () => {
  it('unions permissions across roles and loads department scopes', async () => {
    const r1 = await makeRole(['user.view']);
    const r2 = await makeRole(['role.view', 'user.view']);
    const dept = await db.department.create({ data: { code: `D${next()}`, name: 'WH' } });
    const user = await db.user.create({
      data: {
        username: `ctx.${next()}`,
        displayName: 'Ctx',
        passwordHash: 'x',
        dataScope: 'DEPARTMENTS',
        roles: { create: [{ roleId: r1.id }, { roleId: r2.id }] },
        departmentScopes: { create: [{ departmentId: dept.id }] },
      },
    });
    const ctx = await loadAuthContext(db, user.id);
    expect(ctx).not.toBeNull();
    expect([...ctx!.permissions].sort()).toEqual(['role.view', 'user.view']);
    expect(ctx!.departmentIds).toEqual([dept.id]);
    expect(ctx!.roleCodes.sort()).toEqual([r1.code, r2.code].sort());
    expect(ctx).toMatchObject({ dataScope: 'DEPARTMENTS', isActive: true, sessionVersion: 1 });
  });

  it('returns null for an unknown user', async () => {
    expect(await loadAuthContext(db, '00000000-0000-7000-8000-000000000000')).toBeNull();
  });

  it('a bumped session version invalidates the old token', async () => {
    const user = await db.user.create({
      data: { username: `sv.${next()}`, displayName: 'SV', passwordHash: 'x' },
    });
    const now = Math.floor(Date.now() / 1000);
    const before = await loadAuthContext(db, user.id);
    expect(isSessionValid({ sv: 1, iat: now }, before!, 8, now)).toBe(true);
    await db.user.update({ where: { id: user.id }, data: { sessionVersion: { increment: 1 } } });
    const after = await loadAuthContext(db, user.id);
    expect(isSessionValid({ sv: 1, iat: now }, after!, 8, now)).toBe(false);
  });
});

describe('getSetting', () => {
  it('falls back to the default when the stored value is invalid', async () => {
    await db.systemSetting.upsert({
      where: { key: 'auth.sessionHours' },
      create: { key: 'auth.sessionHours', value: 'eight' },
      update: { value: 'eight' },
    });
    expect(await getSetting(db, 'auth.sessionHours')).toBe(8);
  });

  it('returns the stored value when valid', async () => {
    await db.systemSetting.upsert({
      where: { key: 'scoring.decimalPrecision' },
      create: { key: 'scoring.decimalPrecision', value: 3 },
      update: { value: 3 },
    });
    expect(await getSetting(db, 'scoring.decimalPrecision')).toBe(3);
  });
});
