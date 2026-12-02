import { afterAll, describe, expect, it } from 'vitest';
import { healthResponse } from '@/lib/health';
import type { DbClient } from '@/lib/prisma-client';
import { testDb } from './helpers';

const db = testDb();
afterAll(async () => {
  await db.$disconnect();
});

describe('healthResponse', () => {
  it('returns 200 when the database answers', async () => {
    const res = await healthResponse(db);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ status: 'ok', db: 'ok' });
  });

  it('returns 503 without leaking error details when the database is down', async () => {
    const broken = {
      $queryRaw: () => Promise.reject(new Error('password authentication failed for user "epe"')),
    } as unknown as DbClient;
    const res = await healthResponse(broken);
    expect(res.status).toBe(503);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ status: 'error', db: 'error' });
    expect(text).not.toContain('password');
  });
});
