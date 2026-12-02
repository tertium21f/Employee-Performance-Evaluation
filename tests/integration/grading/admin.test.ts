import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_GRADING_ITEMS } from '@/modules/grading';
import { createGradingVersion, getGradingScale } from '@/modules/grading/admin';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { ensureRoles, makeActor, testDb } from '../helpers';
import { fillAndSubmit, makeOpenWorld } from '../evaluations/world';

const getSessionUser = vi.fn<() => Promise<AuthContext | null>>();
vi.mock('@/modules/auth/session', () => ({ getSessionUser: () => getSessionUser() }));
vi.mock('@/lib/db', async () => {
  const { createPrismaClient } = await import('@/lib/prisma-client');
  return { prisma: createPrismaClient(process.env.DATABASE_URL) };
});
const listRoute = await import('@/app/api/v1/grading-scales/route');
const versionsRoute = await import('@/app/api/v1/grading-scales/[code]/versions/route');

const APP = 'http://localhost:3000';
const db = testDb();
let admin: AuthContext;
let hr: AuthContext;
const NEW = [
  { code: 'X', label: 'สูง', minScore: '99', minInclusive: true },
  { code: 'Y', label: 'ต่ำ', minScore: '0', minInclusive: true },
];
const latest = async () => (await getGradingScale(db)).current.versionNo;
const post = (code: string, body: unknown) =>
  versionsRoute.POST(
    new Request(`${APP}/x`, {
      method: 'POST',
      headers: { origin: APP },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ code }) },
  );

beforeAll(async () => {
  await ensureRoles(db);
  admin = { ...(await makeActor(db, [])), permissions: new Set(['system.all']) };
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
});
beforeEach(() => {
  process.env.APP_URL = APP;
});
afterAll(async () => {
  // later test files open periods on the latest DEFAULT version: put the seed scale back on top
  await createGradingVersion(db, admin, 'DEFAULT', {
    basedOnVersionNo: await latest(),
    note: 'restore after tests',
    items: DEFAULT_GRADING_ITEMS,
  });
  await db.$disconnect();
});

describe('grading scale versions', () => {
  it('shows the current version and the periods that use it', async () => {
    const w = await makeOpenWorld(db, hr);
    const s = await getGradingScale(db);
    expect(s.code).toBe('DEFAULT');
    expect(s.current.items.map((i) => i.code)).toEqual(DEFAULT_GRADING_ITEMS.map((i) => i.code));
    expect(s.current.usedByPeriods.map((p) => p.id)).toContain(w.periodId);
    expect(s.history[0]!.versionNo).toBe(s.current.versionNo);
  });

  it('a new version leaves periods already open on the old one (Review Focus 3)', async () => {
    const before = await makeOpenWorld(db, hr);
    const v = await createGradingVersion(db, admin, 'DEFAULT', {
      basedOnVersionNo: await latest(),
      note: 'ทดสอบ',
      items: NEW,
    });
    expect(v.items.map((i) => i.code)).toEqual(['X', 'Y']);
    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: 'GRADING_SCALE_VERSION_CREATE' },
      orderBy: { id: 'desc' },
    });
    expect(audit.reason).toBe('ทดสอบ');

    const id = before.evaluationOf(before.staff[0]!.id);
    await fillAndSubmit(db, before, id);
    expect((await db.evaluation.findUniqueOrThrow({ where: { id } })).gradeCode).toBe('A+');

    const after = await makeOpenWorld(db, hr);
    const p = await db.evaluationPeriod.findUniqueOrThrow({ where: { id: after.periodId } });
    expect(p.gradingScaleVersionId).toBe(v.id);
    const id2 = after.evaluationOf(after.staff[0]!.id);
    await fillAndSubmit(db, after, id2);
    expect((await db.evaluation.findUniqueOrThrow({ where: { id: id2 } })).gradeCode).toBe('X');
  });

  it('rejects gaps, overlaps and stale bases (Review Focus 3)', async () => {
    const base = await latest();
    await expect(
      createGradingVersion(db, admin, 'DEFAULT', {
        basedOnVersionNo: base,
        items: [{ code: 'A', label: 'a', minScore: '50', minInclusive: true }],
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION', details: { items: expect.any(Array) } });
    await expect(
      createGradingVersion(db, admin, 'DEFAULT', {
        basedOnVersionNo: base,
        items: [
          { code: 'A', label: 'a', minScore: '50', minInclusive: true },
          { code: 'B', label: 'b', minScore: '60', minInclusive: true },
          { code: 'C', label: 'c', minScore: '0', minInclusive: true },
        ],
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION', details: { 'items.1': expect.any(Array) } });

    const results = await Promise.allSettled([
      createGradingVersion(db, admin, 'DEFAULT', { basedOnVersionNo: base, items: NEW }),
      createGradingVersion(db, admin, 'DEFAULT', { basedOnVersionNo: base, items: NEW }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({
      reason: { code: 'VERSION_CONFLICT' },
    });
  });

  it('API: HR may read but not create; unknown scale is 404', async () => {
    getSessionUser.mockResolvedValue(hr);
    expect(
      (await listRoute.GET(new Request(`${APP}/x`), { params: Promise.resolve({}) })).status,
    ).toBe(200);
    expect((await post('DEFAULT', { basedOnVersionNo: 1, items: NEW })).status).toBe(403);
    getSessionUser.mockResolvedValue(admin);
    expect((await post('NOPE', { basedOnVersionNo: 1, items: NEW })).status).toBe(404);
    expect((await post('DEFAULT', { basedOnVersionNo: await latest(), items: NEW })).status).toBe(
      200,
    );
  });
});
