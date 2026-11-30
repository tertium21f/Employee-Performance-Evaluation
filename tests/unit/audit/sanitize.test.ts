import { describe, expect, it } from 'vitest';
import { Decimal } from '@/modules/scoring/decimal';
import { sanitizeForAudit } from '@/modules/audit/service';

describe('sanitizeForAudit', () => {
  it('removes secret-like keys at every depth, case-insensitively', () => {
    const input = {
      username: 'a',
      passwordHash: 'x',
      Password: 'y',
      nested: { apiToken: 't', ok: 1 },
      list: [{ clientSecret: 's' }],
    };
    expect(sanitizeForAudit(input)).toEqual({ username: 'a', nested: { ok: 1 }, list: [{}] });
  });

  it('serializes dates and decimals', () => {
    expect(
      sanitizeForAudit({ at: new Date('2026-01-02T03:04:05.000Z'), w: new Decimal('33.33') }),
    ).toEqual({
      at: '2026-01-02T03:04:05.000Z',
      w: '33.33',
    });
  });

  it('keeps primitives and null as is', () => {
    expect(sanitizeForAudit('x')).toBe('x');
    expect(sanitizeForAudit(5)).toBe(5);
    expect(sanitizeForAudit(null)).toBeNull();
    expect(sanitizeForAudit(undefined)).toBeUndefined();
  });

  it('serializes bigint ids as strings', () => {
    expect(sanitizeForAudit({ id: BigInt(10) })).toEqual({ id: '10' });
  });
});
