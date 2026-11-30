import { describe, expect, it } from 'vitest';
import { passwordSchema } from '@/modules/auth/password-policy';

describe('passwordSchema', () => {
  it('enforces the minimum and maximum length', () => {
    expect(passwordSchema(10).safeParse('short').success).toBe(false);
    expect(passwordSchema(10).safeParse('x'.repeat(129)).success).toBe(false);
    expect(passwordSchema(10).safeParse('Correct-Pass-1').success).toBe(true);
  });

  it('rejects a password equal to the username, ignoring case', () => {
    expect(passwordSchema(7, 'somchai').safeParse('SOMCHAI').success).toBe(false);
    expect(passwordSchema(7, 'somchai').safeParse('somchai1').success).toBe(true);
  });
});
