import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadAuthContext } from '@/modules/auth/context';
import { createRole, deleteRole, listRoles, updateRole } from '@/modules/rbac/service';
import { ensureRoles, makeActor, next, testDb } from '../helpers';

const db = testDb();
let actor: Awaited<ReturnType<typeof makeActor>>;
let roles: Record<string, string>;

beforeAll(async () => {
  roles = await ensureRoles(db);
  actor = await makeActor(db, ['system.all']);
});
afterAll(async () => {
  await db.$disconnect();
});

const code = () =>
  `QA_${next()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')}`;

describe('rbac service', () => {
  it('requires an upper-case role code', async () => {
    await expect(
      createRole(db, actor, { code: 'qa_lead', name: 'QA', permissionCodes: [] }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('creates a role and rejects a duplicate code', async () => {
    const c = code();
    const { id } = await createRole(db, actor, {
      code: c,
      name: 'QA Lead',
      permissionCodes: ['report.view'],
    });
    expect(id).toBeTruthy();
    await expect(
      createRole(db, actor, { code: c, name: 'Again', permissionCodes: [] }),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });

  it('rejects unknown permission codes', async () => {
    await expect(
      createRole(db, actor, { code: code(), name: 'X', permissionCodes: ['nope.view'] }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('permission changes apply to members on their next request and are audited', async () => {
    const { id } = await createRole(db, actor, {
      code: code(),
      name: 'Viewer',
      permissionCodes: ['report.view'],
    });
    const member = await db.user.create({
      data: {
        username: `m.${next()}`,
        displayName: 'M',
        passwordHash: 'x',
        roles: { create: [{ roleId: id }] },
      },
    });
    await updateRole(db, actor, id, { permissionCodes: ['report.view', 'report.export'] });
    const ctx = await loadAuthContext(db, member.id);
    expect([...ctx!.permissions].sort()).toEqual(['report.export', 'report.view']);
    const log = await db.auditLog.findFirstOrThrow({
      where: { recordId: id, action: 'ROLE_UPDATE_PERMISSIONS' },
    });
    expect(log.previousValue).toEqual(['report.view']);
    expect(log.newValue).toEqual(['report.export', 'report.view']);
  });

  it('SUPER_ADMIN must keep system.all', async () => {
    await expect(
      updateRole(db, actor, roles.SUPER_ADMIN!, { permissionCodes: ['user.view'] }),
    ).rejects.toMatchObject({ code: 'LAST_SUPER_ADMIN' });
  });

  it('system roles cannot be deleted', async () => {
    await expect(deleteRole(db, actor, roles.SUPERVISOR!)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('roles with members cannot be deleted', async () => {
    const { id } = await createRole(db, actor, { code: code(), name: 'Busy', permissionCodes: [] });
    await db.user.create({
      data: {
        username: `b.${next()}`,
        displayName: 'B',
        passwordHash: 'x',
        roles: { create: [{ roleId: id }] },
      },
    });
    await expect(deleteRole(db, actor, id)).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('deletes an unused custom role', async () => {
    const { id } = await createRole(db, actor, {
      code: code(),
      name: 'Temp',
      permissionCodes: ['report.view'],
    });
    await deleteRole(db, actor, id);
    expect(await db.role.findUnique({ where: { id } })).toBeNull();
    expect(await db.auditLog.count({ where: { recordId: id, action: 'ROLE_DELETE' } })).toBe(1);
  });

  it('lists roles with member counts and permission codes', async () => {
    const list = await listRoles(db);
    const sup = list.find((r) => r.code === 'SUPERVISOR')!;
    expect(sup.isSystem).toBe(true);
    expect(sup.permissionCodes).toContain('evaluation.submit');
    expect(typeof sup.userCount).toBe('number');
  });

  it('returns NOT_FOUND for an unknown role', async () => {
    await expect(
      updateRole(db, actor, '00000000-0000-7000-8000-00000000beef', { name: 'x' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  describe('role.manage without system.all cannot escalate', () => {
    it('cannot add an administration permission it does not hold', async () => {
      const manager = await makeActor(db, ['role.view', 'role.manage']);
      const { id } = await createRole(db, actor, {
        code: code(),
        name: 'Plain',
        permissionCodes: [],
      });
      await expect(
        updateRole(db, manager, id, { permissionCodes: ['user.edit'] }),
      ).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });
      await expect(
        updateRole(db, manager, id, { permissionCodes: ['report.view'] }),
      ).resolves.toBeUndefined();
    });

    it('cannot create a role with system.all or touch the super admin role', async () => {
      const manager = await makeActor(db, ['role.view', 'role.manage']);
      await expect(
        createRole(db, manager, { code: code(), name: 'Sneaky', permissionCodes: ['system.all'] }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(
        updateRole(db, manager, roles.SUPER_ADMIN!, { name: 'Renamed' }),
      ).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });
    });
  });

  it('a malformed id is NOT_FOUND', async () => {
    await expect(updateRole(db, actor, 'abc', { name: 'x' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(deleteRole(db, actor, 'abc')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
