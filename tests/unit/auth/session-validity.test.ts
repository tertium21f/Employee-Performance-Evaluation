import { describe, expect, it } from 'vitest';
import { isSessionValid } from '@/modules/auth/session-validity';

const now = 1_800_000_000;
const user = { isActive: true, sessionVersion: 3 };

describe('isSessionValid', () => {
  it('accepts a fresh token for an active user with the same session version', () => {
    expect(isSessionValid({ sv: 3, iat: now - 60 }, user, 8, now)).toBe(true);
  });

  it('rejects an inactive user', () => {
    expect(isSessionValid({ sv: 3, iat: now - 60 }, { ...user, isActive: false }, 8, now)).toBe(
      false,
    );
  });

  it('rejects a token from before a password reset or deactivation', () => {
    expect(isSessionValid({ sv: 2, iat: now - 60 }, user, 8, now)).toBe(false);
  });

  it('rejects a token older than the configured session length', () => {
    expect(isSessionValid({ sv: 3, iat: now - 9 * 3600 }, user, 8, now)).toBe(false);
  });

  it('treats the exact expiry second as expired', () => {
    expect(isSessionValid({ sv: 3, iat: now - 8 * 3600 }, user, 8, now)).toBe(false);
    expect(isSessionValid({ sv: 3, iat: now - 8 * 3600 + 1 }, user, 8, now)).toBe(true);
  });
});
