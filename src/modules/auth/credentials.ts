import type { DbClient } from '@/lib/prisma-client';
import { hashPassword, verifyPassword } from './password';
import { normalizeUsername } from './username';

export const LOGIN_WINDOW_MINUTES = 15;
/** Design §13: failures per username + IP before that pair is locked. */
export const MAX_FAILS_PER_USER_IP = 5;
/** Ceiling per username across all IPs (slows distributed guessing). */
export const MAX_FAILS_PER_USER = 20;
export const MAX_FAILS_PER_IP = 20;

export type VerifyResult =
  | { ok: true; user: { id: string; sessionVersion: number } }
  | { ok: false; reason: 'INVALID' | 'RATE_LIMITED' };

let dummyHash: Promise<string> | undefined;
/** Verifying against a fixed hash keeps response time similar for unknown usernames. */
const getDummyHash = () => (dummyHash ??= hashPassword('dummy-password-for-timing-only'));

/**
 * Checks a login attempt (Design §13). Lockout state is derived from `login_attempts` only, so
 * unknown usernames are counted exactly like real ones. Attempts for one username are
 * serialised with an advisory lock so concurrent requests cannot exceed the limits, and a
 * successful login resets the count for that username.
 */
export async function verifyCredentials(
  db: DbClient,
  input: { username: string; password: string; ip: string },
  now: Date = new Date(),
): Promise<VerifyResult> {
  const username = normalizeUsername(input.username);
  const userKey = `u:${username}`;
  const pairKey = `ui:${username}|${input.ip}`;
  const ipKey = `ip:${input.ip}`;
  // Without a trusted proxy header every client looks the same; an IP-wide limit would then let
  // anyone lock out everybody, so it only applies when the address is known.
  const ipKnown = input.ip !== 'unknown';
  const windowStart = new Date(now.getTime() - LOGIN_WINDOW_MINUTES * 60 * 1000);
  const dummy = await getDummyHash();

  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userKey}))`;

      const lastSuccess = await tx.loginAttempt.findFirst({
        where: { key: userKey, success: true },
        orderBy: { attemptedAt: 'desc' },
        select: { attemptedAt: true },
      });
      const since =
        lastSuccess && lastSuccess.attemptedAt > windowStart
          ? lastSuccess.attemptedAt
          : windowStart;
      const failures = (key: string, from: Date) =>
        tx.loginAttempt.count({ where: { key, success: false, attemptedAt: { gt: from } } });

      // sequential: parallel queries on one transaction client are unsafe with pg
      const pairFails = await failures(pairKey, since);
      const userFails = await failures(userKey, since);
      const ipFails = ipKnown ? await failures(ipKey, windowStart) : 0;
      if (
        pairFails >= MAX_FAILS_PER_USER_IP ||
        userFails >= MAX_FAILS_PER_USER ||
        ipFails >= MAX_FAILS_PER_IP
      ) {
        return { ok: false, reason: 'RATE_LIMITED' } as const;
      }

      const user = await tx.user.findUnique({
        where: { username },
        select: { id: true, passwordHash: true, isActive: true, sessionVersion: true },
      });
      const passwordOk = await verifyPassword(user?.passwordHash ?? dummy, input.password);

      if (!user || !user.isActive || !passwordOk) {
        await tx.loginAttempt.createMany({
          data: [pairKey, userKey, ...(ipKnown ? [ipKey] : [])].map((key) => ({
            key,
            success: false,
            attemptedAt: now,
          })),
        });
        return { ok: false, reason: 'INVALID' } as const;
      }

      await tx.loginAttempt.create({ data: { key: userKey, success: true, attemptedAt: now } });
      await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: now } });
      return { ok: true, user: { id: user.id, sessionVersion: user.sessionVersion } } as const;
    },
    { maxWait: 10_000, timeout: 20_000 },
  );
}
