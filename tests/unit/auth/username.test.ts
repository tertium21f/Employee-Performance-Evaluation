import { describe, expect, it } from 'vitest';
import { normalizeUsername, usernameSchema } from '@/modules/auth/username';

describe('username', () => {
  it('normalizes case and surrounding whitespace', () => {
    expect(normalizeUsername(' Admin ')).toBe('admin');
  });

  it.each(['ab', 'a b', 'ผู้ใช้', 'x'.repeat(51), 'user@site'])('rejects %j', (v) => {
    expect(usernameSchema.safeParse(v).success).toBe(false);
  });

  it('accepts and normalizes a valid username', () => {
    expect(usernameSchema.parse(' Sup.Warehouse ')).toBe('sup.warehouse');
  });
});
