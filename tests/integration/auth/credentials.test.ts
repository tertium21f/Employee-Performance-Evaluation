import { afterAll, describe, expect, it } from 'vitest';
import { hashPassword } from '@/modules/auth/password';
import { verifyCredentials } from '@/modules/auth/credentials';
import { next, testDb } from '../helpers';

const db = testDb();
const PASSWORD = 'Correct-Pass-1';
let hash: string;

afterAll(async () => {
  await db.$disconnect();
});

async function makeLoginUser(overrides: { isActive?: boolean } = {}) {
  hash ??= await hashPassword(PASSWORD);
  const username = `login.${next()}`;
  const user = await db.user.create({
    data: {
      username,
      displayName: 'Login User',
      passwordHash: hash,
      isActive: overrides.isActive ?? true,
    },
  });
  return { username, user };
}
const ip = () =>
  `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;

describe('verifyCredentials', () => {
  it('accepts the right password regardless of username case and whitespace', async () => {
    const { username, user } = await makeLoginUser();
    const r = await verifyCredentials(db, {
      username: ` ${username.toUpperCase()} `,
      password: PASSWORD,
      ip: ip(),
    });
    expect(r).toEqual({ ok: true, user: { id: user.id, sessionVersion: 1 } });
    const after = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.lastLoginAt).not.toBeNull();
  });

  it('rejects a wrong password as INVALID', async () => {
    const { username } = await makeLoginUser();
    expect(await verifyCredentials(db, { username, password: 'nope-nope-1', ip: ip() })).toEqual({
      ok: false,
      reason: 'INVALID',
    });
  });

  it('rejects an inactive user with the right password as INVALID', async () => {
    const { username } = await makeLoginUser({ isActive: false });
    expect(await verifyCredentials(db, { username, password: PASSWORD, ip: ip() })).toEqual({
      ok: false,
      reason: 'INVALID',
    });
  });

  it('locks a username from one IP after 5 failures even for the right password', async () => {
    const { username } = await makeLoginUser();
    const attacker = ip();
    for (let i = 0; i < 5; i++) {
      await verifyCredentials(db, { username, password: 'wrong-pass-1', ip: attacker });
    }
    expect(await verifyCredentials(db, { username, password: PASSWORD, ip: attacker })).toEqual({
      ok: false,
      reason: 'RATE_LIMITED',
    });
  });

  it('treats an unknown username the same way (no account enumeration)', async () => {
    const username = `ghost.${next()}`;
    const from = ip();
    for (let i = 0; i < 5; i++) {
      expect(await verifyCredentials(db, { username, password: 'x-x-x-x-x-1', ip: from })).toEqual({
        ok: false,
        reason: 'INVALID',
      });
    }
    expect(await verifyCredentials(db, { username, password: 'x-x-x-x-x-1', ip: from })).toEqual({
      ok: false,
      reason: 'RATE_LIMITED',
    });
  });

  it('ignores failures older than the 15 minute window', async () => {
    const { username } = await makeLoginUser();
    const past = new Date(Date.now() - 16 * 60 * 1000);
    const from = ip();
    for (let i = 0; i < 5; i++) {
      await verifyCredentials(db, { username, password: 'wrong-pass-1', ip: from }, past);
    }
    const r = await verifyCredentials(db, { username, password: PASSWORD, ip: ip() });
    expect(r.ok).toBe(true);
  });

  it('locks an IP after 20 failures across usernames', async () => {
    const shared = ip();
    for (let i = 0; i < 20; i++) {
      await verifyCredentials(db, {
        username: `spray.${next()}`,
        password: 'x-x-x-x-x-1',
        ip: shared,
      });
    }
    const { username } = await makeLoginUser();
    expect(await verifyCredentials(db, { username, password: PASSWORD, ip: shared })).toEqual({
      ok: false,
      reason: 'RATE_LIMITED',
    });
  });

  it('does not apply the IP limit when the client IP is unknown (no shared lockout)', async () => {
    for (let i = 0; i < 20; i++) {
      await verifyCredentials(db, {
        username: `anon.${next()}`,
        password: 'x-x-x-x-x-1',
        ip: 'unknown',
      });
    }
    const { username } = await makeLoginUser();
    const r = await verifyCredentials(db, { username, password: PASSWORD, ip: 'unknown' });
    expect(r.ok).toBe(true);
  });

  it('a lockout from one IP does not block the real user on another IP (spec: per username+IP)', async () => {
    const { username } = await makeLoginUser();
    const attacker = ip();
    for (let i = 0; i < 6; i++) {
      await verifyCredentials(db, { username, password: 'wrong-pass-1', ip: attacker });
    }
    expect((await verifyCredentials(db, { username, password: PASSWORD, ip: ip() })).ok).toBe(true);
  });

  it('20 failures across many IPs lock the username everywhere', async () => {
    const { username } = await makeLoginUser();
    for (let i = 0; i < 20; i++) {
      await verifyCredentials(db, { username, password: 'wrong-pass-1', ip: ip() });
    }
    expect(await verifyCredentials(db, { username, password: PASSWORD, ip: ip() })).toEqual({
      ok: false,
      reason: 'RATE_LIMITED',
    });
  });

  it('a successful login resets the failure count', async () => {
    const { username } = await makeLoginUser();
    const from = ip();
    for (let i = 0; i < 4; i++) {
      await verifyCredentials(db, { username, password: 'typo-pass-1', ip: from });
    }
    expect((await verifyCredentials(db, { username, password: PASSWORD, ip: from })).ok).toBe(true);
    await verifyCredentials(db, { username, password: 'typo-pass-1', ip: from });
    expect((await verifyCredentials(db, { username, password: PASSWORD, ip: from })).ok).toBe(true);
  });

  it('concurrent wrong attempts cannot exceed the limit', async () => {
    const { username } = await makeLoginUser();
    const from = ip();
    const results = await Promise.all(
      Array.from({ length: 15 }, () =>
        verifyCredentials(db, { username, password: 'wrong-pass-1', ip: from }),
      ),
    );
    expect(results.filter((r) => !r.ok && r.reason === 'INVALID').length).toBeLessThanOrEqual(5);
  });
});
