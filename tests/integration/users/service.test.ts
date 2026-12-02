import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { verifyPassword } from '@/modules/auth/password';
import { createUser, getUser, listUsers, resetPassword, updateUser } from '@/modules/users/service';
import { ctxFor, ensureRoles, makeActor, makeEmployee, next, testDb } from '../helpers';

const db = testDb();
let actor: Awaited<ReturnType<typeof makeActor>>;
let roles: Record<string, string>;

beforeAll(async () => {
  roles = await ensureRoles(db);
  actor = await makeActor(db, ['system.all']);
  // Start from a known state: no active super admins except the ones these tests create.
  await db.user.updateMany({
    where: { roles: { some: { roleId: roles.SUPER_ADMIN } } },
    data: { isActive: false },
  });
});
afterAll(async () => {
  await db.$disconnect();
});

const input = (overrides: Record<string, unknown> = {}) => ({
  username: `user.${next()}`,
  displayName: 'สมชาย ใจดี',
  email: null,
  employeeId: null,
  roleIds: [roles.SUPERVISOR!],
  dataScope: 'ASSIGNED' as const,
  departmentIds: [],
  password: 'Initial-Pass-1',
  ...overrides,
});

describe('users service', () => {
  it('normalizes usernames and rejects case/whitespace duplicates', async () => {
    const base = `dup.${next()}`;
    await createUser(db, actor, input({ username: ` ${base.toUpperCase()} ` }));
    await expect(createUser(db, actor, input({ username: base }))).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });

  it('never returns the password hash and forces a password change', async () => {
    const { id } = await createUser(db, actor, input());
    const user = await getUser(db, id);
    expect(user).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(user)).not.toContain('argon2');
    const row = await db.user.findUniqueOrThrow({ where: { id } });
    expect(row.mustChangePassword).toBe(true);
  });

  it('requires departments for DEPARTMENTS scope', async () => {
    await expect(
      createUser(db, actor, input({ dataScope: 'DEPARTMENTS', departmentIds: [] })),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('rejects a weak initial password', async () => {
    await expect(createUser(db, actor, input({ password: 'short' }))).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });

  it('rejects linking an employee that already has a user', async () => {
    const emp = await makeEmployee(db);
    await createUser(db, actor, input({ employeeId: emp.id }));
    await expect(createUser(db, actor, input({ employeeId: emp.id }))).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });

  it('deactivation revokes sessions and is audited', async () => {
    const { id } = await createUser(db, actor, input());
    const before = await db.user.findUniqueOrThrow({ where: { id } });
    await updateUser(db, actor, id, { version: before.version, isActive: false });
    const after = await db.user.findUniqueOrThrow({ where: { id } });
    expect(after.isActive).toBe(false);
    expect(after.sessionVersion).toBe(before.sessionVersion + 1);
    expect(await db.auditLog.count({ where: { recordId: id, action: 'USER_DEACTIVATE' } })).toBe(1);
  });

  it('changing roles revokes sessions and audits the role change', async () => {
    const { id } = await createUser(db, actor, input());
    const before = await db.user.findUniqueOrThrow({ where: { id } });
    await updateUser(db, actor, id, { version: before.version, roleIds: [roles.APPROVER!] });
    const after = await db.user.findUniqueOrThrow({ where: { id }, include: { roles: true } });
    expect(after.roles.map((r) => r.roleId)).toEqual([roles.APPROVER]);
    expect(after.sessionVersion).toBe(before.sessionVersion + 1);
    expect(await db.auditLog.count({ where: { recordId: id, action: 'USER_ROLES_CHANGE' } })).toBe(
      1,
    );
  });

  it('rejects a stale version', async () => {
    const { id } = await createUser(db, actor, input());
    await updateUser(db, actor, id, { version: 1, displayName: 'A' });
    await expect(updateUser(db, actor, id, { version: 1, displayName: 'B' })).rejects.toMatchObject(
      {
        code: 'VERSION_CONFLICT',
      },
    );
  });

  it('keeps at least one active super admin', async () => {
    const { id: sa1 } = await createUser(
      db,
      actor,
      input({ roleIds: [roles.SUPER_ADMIN!], dataScope: 'ALL' }),
    );
    const self = ctxFor(['system.all'], { userId: sa1 });
    const v1 = (await db.user.findUniqueOrThrow({ where: { id: sa1 } })).version;

    await expect(updateUser(db, self, sa1, { version: v1, isActive: false })).rejects.toMatchObject(
      {
        code: 'LAST_SUPER_ADMIN',
      },
    );
    await expect(
      updateUser(db, self, sa1, { version: v1, roleIds: [roles.SUPERVISOR!] }),
    ).rejects.toMatchObject({ code: 'LAST_SUPER_ADMIN' });
    const unchanged = await db.user.findUniqueOrThrow({
      where: { id: sa1 },
      include: { roles: true },
    });
    expect(unchanged.isActive).toBe(true);
    expect(unchanged.roles.map((r) => r.roleId)).toEqual([roles.SUPER_ADMIN]);

    await createUser(db, actor, input({ roleIds: [roles.SUPER_ADMIN!], dataScope: 'ALL' }));
    await expect(
      updateUser(db, self, sa1, { version: v1, isActive: false }),
    ).resolves.toBeUndefined();
  });

  it('reset password forces a change, revokes sessions and verifies', async () => {
    const { id } = await createUser(db, actor, input());
    await db.user.update({ where: { id }, data: { mustChangePassword: false } });
    const before = await db.user.findUniqueOrThrow({ where: { id } });
    await resetPassword(db, actor, id, 'Reset-Password-1');
    const after = await db.user.findUniqueOrThrow({ where: { id } });
    expect(after.mustChangePassword).toBe(true);
    expect(after.sessionVersion).toBe(before.sessionVersion + 1);
    expect(await verifyPassword(after.passwordHash, 'Reset-Password-1')).toBe(true);
    expect(
      await db.auditLog.count({ where: { recordId: id, action: 'USER_RESET_PASSWORD' } }),
    ).toBe(1);
  });

  it('lists with search and pagination', async () => {
    const tag = next();
    for (let i = 0; i < 3; i++) {
      await createUser(
        db,
        actor,
        input({ username: `list.${tag}.${i}`, displayName: `รายการ ${tag}` }),
      );
    }
    const page1 = await listUsers(db, { page: 1, pageSize: 2, search: tag });
    expect(page1.total).toBe(3);
    expect(page1.items).toHaveLength(2);
    const page2 = await listUsers(db, { page: 2, pageSize: 2, search: tag.toUpperCase() });
    expect(page2.items).toHaveLength(1);
  });

  it('returns NOT_FOUND for an unknown user', async () => {
    await expect(getUser(db, '00000000-0000-7000-8000-00000000dead')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  describe('delegated administration cannot escalate', () => {
    const delegated = ['user.view', 'user.create', 'user.edit', 'user.delete'];

    it('cannot create a super admin', async () => {
      const hr = await makeActor(db, delegated);
      await expect(
        createUser(db, hr, input({ roleIds: [roles.SUPER_ADMIN!], dataScope: 'ALL' })),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    });

    it('can still create an ordinary supervisor', async () => {
      const hr = await makeActor(db, delegated);
      await expect(createUser(db, hr, input())).resolves.toHaveProperty('id');
    });

    it('cannot add the super admin role to themselves', async () => {
      const hr = await makeActor(db, delegated);
      const self = await db.user.findUniqueOrThrow({ where: { id: hr.userId } });
      await expect(
        updateUser(db, hr, hr.userId, { version: self.version, roleIds: [roles.SUPER_ADMIN!] }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    });

    it('cannot reset the password of or deactivate a super admin', async () => {
      const hr = await makeActor(db, delegated);
      const { id } = await createUser(
        db,
        actor,
        input({ roleIds: [roles.SUPER_ADMIN!], dataScope: 'ALL' }),
      );
      const v = (await db.user.findUniqueOrThrow({ where: { id } })).version;
      await expect(resetPassword(db, hr, id, 'Takeover-Pass-1')).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });
      await expect(updateUser(db, hr, id, { version: v, isActive: false })).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });
    });
  });

  it('activating or deactivating requires user.delete', async () => {
    const editor = await makeActor(db, ['user.view', 'user.edit']);
    const { id } = await createUser(db, actor, input());
    const v = (await db.user.findUniqueOrThrow({ where: { id } })).version;
    await expect(updateUser(db, editor, id, { version: v, isActive: false })).rejects.toMatchObject(
      {
        code: 'FORBIDDEN',
      },
    );
    await expect(
      updateUser(db, editor, id, { version: v, displayName: 'ok' }),
    ).resolves.toBeUndefined();
  });

  it('concurrent deactivation of the last two super admins leaves one active', async () => {
    await db.user.updateMany({
      where: { roles: { some: { roleId: roles.SUPER_ADMIN } } },
      data: { isActive: false },
    });
    const a = await createUser(
      db,
      actor,
      input({ roleIds: [roles.SUPER_ADMIN!], dataScope: 'ALL' }),
    );
    const b = await createUser(
      db,
      actor,
      input({ roleIds: [roles.SUPER_ADMIN!], dataScope: 'ALL' }),
    );
    const ver = async (id: string) => (await db.user.findUniqueOrThrow({ where: { id } })).version;
    const results = await Promise.allSettled([
      updateUser(db, actor, a.id, { version: await ver(a.id), isActive: false }),
      updateUser(db, actor, b.id, { version: await ver(b.id), isActive: false }),
    ]);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(await db.user.count({ where: { id: { in: [a.id, b.id] }, isActive: true } })).toBe(1);
  });

  it('a malformed id is NOT_FOUND, not a server error', async () => {
    await expect(getUser(db, 'abc')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(resetPassword(db, actor, 'abc', 'Whatever-Pass-1')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});
