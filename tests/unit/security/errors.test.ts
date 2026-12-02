import { describe, expect, it, vi } from 'vitest';
import { AppError } from '@/lib/errors';
import { errorResponse } from '@/lib/http';
import { th } from '@/lib/i18n/th';

describe('error responses (Requirements §10: no stack traces to users)', () => {
  it('turns an unexpected error into a generic 500 without internals', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = errorResponse(new Error('boom at /app/src/modules/x.ts:12 password=hunter2'));
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({
      error: { code: 'INTERNAL', message: th.errors.unexpected },
    });
    for (const leak of ['boom', '/app/src', 'stack', 'hunter2']) expect(text).not.toContain(leak);
  });
  it('keeps field details for validation errors', async () => {
    const res = errorResponse(new AppError('VALIDATION', 'ข้อมูลไม่ถูกต้อง', { name: ['กรุณากรอกชื่อ'] }));
    expect(res.status).toBe(400);
    expect((await res.json()).error.details).toEqual({ name: ['กรุณากรอกชื่อ'] });
  });
});
