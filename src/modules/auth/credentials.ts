import type { DbClient } from '@/lib/prisma-client';
import { hashPassword, verifyPassword } from './password';
import { normalizeUsername } from './username';

export const LOGIN_WINDOW_MINUTES = 15;
export const MAX_FAILS_PER_USER = 5;
export const MAX_FAILS_PER_IP = 20;

export type VerifyResult =
  | { ok: true; user: { id: string; sessionVersion: number } }
  | { ok: false; reason: 'INVALID' | 'RATE_LIMITED' };

let dummyHash: Promise<string> | undefined;
/** Verifying against a fixed hash keeps response time similar for unknown usernames. */
const getDummyHash = () => (dummyHash ??= hashPassword('dummy-password-for-timing-only'));

/**
 * Checks a login attempt (Design §13). Lockout state is derived from `login_attempts` only,
 * so unknown usernames are counted exactly like real ones.
 */
export async function verifyCredentials(
  db: DbClient,
  input: { username: string; password: string; ip: string },
  now: Date = new Date(),
): Promise<VerifyResult> {
  const username = normalizeUsername(input.username);
  const userKey = `u:${username}`;
  const ipKey = `ip:${input.ip}`;
  const since = new Date(now.getTime() - LOGIN_WINDOW_MINUTES * 60 * 1000);

  // Without a trusted proxy header every client looks the same; an IP limit would then let
  // anyone lock out everybody, so it only applies when the address is known.
  const ipKnown = input.ip !== 'unknown';
  const [userFails, ipFails] = await Promise.all([
    db.loginAttempt.count({ where: { key: userKey, success: false, attemptedAt: { gt: since } } }),
    ipKnown
      ? db.loginAttempt.count({ where: { key: ipKey, success: false, attemptedAt: { gt: since } } })
      : Promise.resolve(0),
  ]);
  if (userFails >= MAX_FAILS_PER_USER || ipFails >= MAX_FAILS_PER_IP) {
    return { ok: false, reason: 'RATE_LIMITED' };
  }

  const user = await db.user.findUnique({
    where: { username },
    select: { id: true, passwordHash: true, isActive: true, sessionVersion: true },
  });
  const passwordOk = await verifyPassword(
    user?.passwordHash ?? (await getDummyHash()),
    input.password,
  );

  if (!user || !user.isActive || !passwordOk) {
    await db.loginAttempt.createMany({
      data: [
        { key: userKey, success: false, attemptedAt: now },
        { key: ipKey, success: false, attemptedAt: now },
      ],
    });
    return { ok: false, reason: 'INVALID' };
  }

  await db.$transaction([
    db.loginAttempt.create({ data: { key: userKey, success: true, attemptedAt: now } }),
    db.user.update({ where: { id: user.id }, data: { lastLoginAt: now } }),
  ]);
  return { ok: true, user: { id: user.id, sessionVersion: user.sessionVersion } };
}
