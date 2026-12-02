import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCategory } from '@/modules/questions/categories';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { ensureRoles, makeActor, next, testDb } from '../helpers';

const getSessionUser = vi.fn<() => Promise<AuthContext | null>>();
vi.mock('@/modules/auth/session', () => ({ getSessionUser: () => getSessionUser() }));
vi.mock('@/lib/db', async () => {
  const { createPrismaClient } = await import('@/lib/prisma-client');
  return { prisma: createPrismaClient(process.env.DATABASE_URL) };
});
const list = await import('@/app/api/v1/questions/route');
const item = await import('@/app/api/v1/questions/[id]/route');
const dup = await import('@/app/api/v1/questions/[id]/duplicate/route');

const APP = 'http://localhost:3000';
const db = testDb();
const actors: Record<string, AuthContext> = {};
let categoryId: string;
const none = { params: Promise.resolve({}) };
const post = (body: unknown) =>
  new Request(`${APP}/api/v1/questions`, {
    method: 'POST',
    headers: { origin: APP },
    body: JSON.stringify(body),
  });
const body = (o: Record<string, unknown> = {}) => ({
  code: `API${next()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')}`.slice(0, 25),
  title: 'คำถาม API',
  categoryId,
  type: 'RATING',
  options: [
    { valueLabel: '1', score: '50' },
    { valueLabel: '2', score: '100' },
  ],
  isRequired: true,
  unansweredPolicy: 'EXCLUDE',
  allowNa: false,
  requireNaReason: false,
  requireComment: false,
  departmentIds: [],
  positionIds: [],
  ...o,
});

beforeAll(async () => {
  await ensureRoles(db);
  for (const r of DEFAULT_ROLES) actors[r.code] = await makeActor(db, r.permissions);
  categoryId = (
    await createCategory(db, actors.HR_ADMIN!, {
      code: `AC${next()}`
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 20),
      name: 'API',
    })
  ).id;
});
beforeEach(() => {
  process.env.APP_URL = APP;
});

describe('questions API', () => {
  it('403 for a supervisor', async () => {
    getSessionUser.mockResolvedValue(actors.SUPERVISOR!);
    expect((await list.GET(new Request(`${APP}/api/v1/questions`), none)).status).toBe(403);
  });

  it('HR creates a rating question; duplicate labels give 400 with details', async () => {
    getSessionUser.mockResolvedValue(actors.HR_ADMIN!);
    expect((await list.POST(post(body()), none)).status).toBe(201);
    const bad = await list.POST(
      post(
        body({
          options: [
            { valueLabel: 'A', score: '1' },
            { valueLabel: 'a', score: '2' },
          ],
        }),
      ),
      none,
    );
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.details['options.1.valueLabel']).toBeDefined();
  });

  it('malformed id → 404; duplicate → 201 with -COPY code', async () => {
    getSessionUser.mockResolvedValue(actors.HR_ADMIN!);
    expect(
      (await item.GET(new Request(`${APP}/x`), { params: Promise.resolve({ id: 'abc' }) })).status,
    ).toBe(404);
    const created = await (await list.POST(post(body()), none)).json();
    const res = await dup.POST(
      new Request(`${APP}/x`, { method: 'POST', headers: { origin: APP } }),
      {
        params: Promise.resolve({ id: created.id }),
      },
    );
    expect(res.status).toBe(201);
    const copy = await (
      await item.GET(new Request(`${APP}/x`), {
        params: Promise.resolve({ id: (await res.json()).id }),
      })
    ).json();
    expect(copy.data.code.endsWith('-COPY')).toBe(true);
  });

  it('pageSize 1000 → 400', async () => {
    getSessionUser.mockResolvedValue(actors.HR_ADMIN!);
    expect(
      (await list.GET(new Request(`${APP}/api/v1/questions?pageSize=1000`), none)).status,
    ).toBe(400);
  });
});
