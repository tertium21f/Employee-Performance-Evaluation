import { afterAll, describe, expect, it } from 'vitest';
import { changeOwnPassword } from '@/modules/auth/account-service';
import { hashPassword, verifyPassword } from '@/modules/auth/password';
import type { AuthContext } from '@/modules/rbac/policy';
import { next, testDb } from '../helpers';

const db = testDb();
afterAll(async () => {
  await db.$disconnect();
});

async function makeUser() {
  const user = await db.user.create({
    data: {
      username: `pw.${next()}`,
      displayName: 'PW',
      passwordHash: await hashPassword('Old-Password-1'),
      mustChangePassword: true,
    },
  });
  const ctx: AuthContext = {
    userId: user.id,
    username: user.username,
    displayName: user.displayName,
    employeeId: null,
    dataScope: 'ASSIGNED',
    departmentIds: [],
    permissions: new Set(),
    roleCodes: [],
    mustChangePassword: true,
  };
  return { user, ctx };
}

describe('changeOwnPassword', () => {
  it('rejects a wrong current password', async () => {
    const { ctx } = await makeUser();
    await expect(
      changeOwnPassword(db, ctx, { currentPassword: 'nope-nope-1', newPassword: 'New-Password-1' }),
    ).rejects.toMatchObject({ code: 'INVALID_PASSWORD' });
  });

  it('rejects reusing the current password', async () => {
    const { ctx } = await makeUser();
    await expect(
      changeOwnPassword(db, ctx, {
        currentPassword: 'Old-Password-1',
        newPassword: 'Old-Password-1',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('changes the password, clears the flag, revokes sessions and audits without secrets', async () => {
    const { user, ctx } = await makeUser();
    await changeOwnPassword(db, ctx, {
      currentPassword: 'Old-Password-1',
      newPassword: 'New-Password-1',
    });
    const after = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(await verifyPassword(after.passwordHash, 'New-Password-1')).toBe(true);
    expect(after.mustChangePassword).toBe(false);
    expect(after.passwordChangedAt).not.toBeNull();
    expect(after.sessionVersion).toBe(user.sessionVersion + 1);
    const log = await db.auditLog.findFirstOrThrow({
      where: { recordId: user.id, action: 'PASSWORD_CHANGE' },
    });
    expect(JSON.stringify([log.previousValue, log.newValue, log.reason])).not.toMatch(
      /argon2|Password-1/,
    );
  });

  it('applies the configured minimum length', async () => {
    await db.systemSetting.upsert({
      where: { key: 'auth.passwordMinLength' },
      create: { key: 'auth.passwordMinLength', value: 12 },
      update: { value: 12 },
    });
    try {
      const { ctx } = await makeUser();
      await expect(
        changeOwnPassword(db, ctx, {
          currentPassword: 'Old-Password-1',
          newPassword: 'Eleven-ch-1',
        }),
      ).rejects.toMatchObject({ code: 'VALIDATION' });
    } finally {
      await db.systemSetting.update({
        where: { key: 'auth.passwordMinLength' },
        data: { value: 10 },
      });
    }
  });
});

describe('revokeSession (logout)', () => {
  it('bumps the session version so a copied cookie stops working', async () => {
    const { revokeSession } = await import('@/modules/auth/account-service');
    const { user } = await makeUser();
    await revokeSession(db, user.id, user.sessionVersion);
    const after = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.sessionVersion).toBe(user.sessionVersion + 1);
  });

  it('does nothing for a token that is already stale', async () => {
    const { revokeSession } = await import('@/modules/auth/account-service');
    const { user } = await makeUser();
    await revokeSession(db, user.id, user.sessionVersion - 1);
    const after = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.sessionVersion).toBe(user.sessionVersion);
  });
});
