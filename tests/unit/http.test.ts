import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { AppError, HTTP_STATUS } from '@/lib/errors';
import { assertSameOrigin, errorResponse, getClientIp, parseJson } from '@/lib/http';
import { th } from '@/lib/i18n/th';

const APP = 'http://localhost:3000';
const req = (method: string, headers: Record<string, string> = {}, body?: string) =>
  new Request(`${APP}/api/v1/x`, { method, headers, body });

describe('errorResponse', () => {
  it('maps AppError to its status and Thai message', async () => {
    const res = errorResponse(new AppError('FORBIDDEN'));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: { code: 'FORBIDDEN', message: th.errors.forbidden },
    });
  });

  it('keeps details for AppError when given', async () => {
    const res = errorResponse(new AppError('VALIDATION', undefined, { field: ['x'] }));
    expect((await res.json()).error.details).toEqual({ field: ['x'] });
  });

  it('hides unknown errors behind a generic 500', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = errorResponse(new Error('db password=hunter2'));
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).not.toContain('password');
    expect(JSON.parse(text).error).toEqual({ code: 'INTERNAL', message: th.errors.unexpected });
    spy.mockRestore();
  });

  it('turns a ZodError into 400 with field errors', async () => {
    const parsed = z.object({ name: z.string().min(2) }).safeParse({ name: 'a' });
    const res = errorResponse(parsed.error);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('VALIDATION');
    expect(body.error.details.name).toBeDefined();
  });

  it('turns a Prisma unique violation into 409', async () => {
    const res = errorResponse(Object.assign(new Error('Unique'), { code: 'P2002' }));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe('CONFLICT');
  });

  it('turns a Prisma foreign-key violation (concurrent delete) into 409', async () => {
    const res = errorResponse(Object.assign(new Error('FK'), { code: 'P2003' }));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe('CONFLICT');
  });

  it('turns a Prisma record-not-found into 404', async () => {
    const res = errorResponse(Object.assign(new Error('No record'), { code: 'P2025' }));
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe('NOT_FOUND');
  });

  it('every error code has a status', () => {
    expect(HTTP_STATUS.RATE_LIMITED).toBe(429);
    expect(HTTP_STATUS.LAST_SUPER_ADMIN).toBe(409);
    expect(HTTP_STATUS.PASSWORD_CHANGE_REQUIRED).toBe(403);
  });
});

describe('assertSameOrigin', () => {
  it('rejects a mutation without Origin', () => {
    expect(() => assertSameOrigin(req('POST'), APP)).toThrow(
      expect.objectContaining({ code: 'BAD_ORIGIN' }),
    );
  });

  it('rejects a foreign Origin', () => {
    expect(() => assertSameOrigin(req('DELETE', { origin: 'http://evil.test' }), APP)).toThrow(
      expect.objectContaining({ code: 'BAD_ORIGIN' }),
    );
  });

  it('accepts the app origin', () => {
    expect(() => assertSameOrigin(req('PATCH', { origin: APP }), `${APP}/`)).not.toThrow();
  });

  it('does not require Origin for GET and HEAD', () => {
    expect(() => assertSameOrigin(req('GET'), APP)).not.toThrow();
    expect(() => assertSameOrigin(req('HEAD'), APP)).not.toThrow();
  });
});

describe('getClientIp', () => {
  it('takes the first forwarded address', () => {
    expect(getClientIp(new Headers({ 'x-forwarded-for': ' 1.2.3.4 , 10.0.0.1' }))).toBe('1.2.3.4');
  });

  it('falls back to unknown', () => {
    expect(getClientIp(new Headers())).toBe('unknown');
  });
});

describe('parseJson', () => {
  const schema = z.object({ a: z.number() });

  it('parses a valid body', async () => {
    await expect(parseJson(req('POST', {}, '{"a":1}'), schema)).resolves.toEqual({ a: 1 });
  });

  it('rejects a non-JSON body as VALIDATION', async () => {
    await expect(parseJson(req('POST', {}, 'not json'), schema)).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });

  it('rejects a schema mismatch with a ZodError', async () => {
    await expect(parseJson(req('POST', {}, '{"a":"x"}'), schema)).rejects.toBeInstanceOf(
      z.ZodError,
    );
  });
});

describe('parseInput', () => {
  it('returns parsed data', async () => {
    const { parseInput } = await import('@/lib/errors');
    expect(parseInput(z.object({ a: z.coerce.number() }), { a: '2' })).toEqual({ a: 2 });
  });

  it('throws AppError VALIDATION with field errors keyed by path', async () => {
    const { parseInput } = await import('@/lib/errors');
    try {
      parseInput(z.object({ a: z.object({ b: z.string() }) }), { a: { b: 1 } });
      expect.unreachable();
    } catch (e) {
      expect(e).toMatchObject({ code: 'VALIDATION' });
      expect((e as AppError).details).toHaveProperty(['a.b']);
    }
  });
});
