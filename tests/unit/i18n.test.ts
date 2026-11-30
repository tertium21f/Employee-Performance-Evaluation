import { describe, expect, it } from 'vitest';
import { th } from '@/lib/i18n/th';

function leaves(value: unknown, path = 'th'): [string, unknown][] {
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => leaves(v, `${path}.${k}`));
  }
  return [[path, value]];
}

describe('th messages', () => {
  it('uses the exact login error copy from the plan', () => {
    expect(th.auth.invalidCredentials).toBe('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
    expect(th.auth.rateLimited).toBe('พยายามเข้าสู่ระบบหลายครั้งเกินไป กรุณารอ 15 นาที');
  });

  it('every message is a non-empty string', () => {
    for (const [path, value] of leaves(th)) {
      expect(typeof value, path).toBe('string');
      expect((value as string).trim().length, path).toBeGreaterThan(0);
    }
  });

  it('has the error keys the HTTP layer relies on', () => {
    for (const key of [
      'forbidden',
      'notFound',
      'unexpected',
      'badOrigin',
      'conflict',
      'validation',
    ] as const) {
      expect(th.errors[key]).toBeTruthy();
    }
  });
});
