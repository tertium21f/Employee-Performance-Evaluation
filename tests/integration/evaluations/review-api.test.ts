import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { ensureRoles, makeActor, testDb } from '../helpers';
import { fillAndSubmit, makeOpenWorld } from './world';

const getSessionUser = vi.fn<() => Promise<AuthContext | null>>();
vi.mock('@/modules/auth/session', () => ({ getSessionUser: () => getSessionUser() }));
vi.mock('@/lib/db', async () => {
  const { createPrismaClient } = await import('@/lib/prisma-client');
  return { prisma: createPrismaClient(process.env.DATABASE_URL) };
});
const reviews = await import('@/app/api/v1/reviews/route');
const detail = await import('@/app/api/v1/evaluations/[id]/review/route');
const begin = await import('@/app/api/v1/evaluations/[id]/begin-review/route');
const approve = await import('@/app/api/v1/evaluations/[id]/approve/route');
const ret = await import('@/app/api/v1/evaluations/[id]/return/route');
const reopen = await import('@/app/api/v1/evaluations/[id]/reopen/route');
const revisions = await import('@/app/api/v1/evaluations/[id]/revisions/route');
const revision = await import('@/app/api/v1/evaluations/[id]/revisions/[revisionNo]/route');
const history = await import('@/app/api/v1/evaluations/history/route');

const APP = 'http://localhost:3000';
const db = testDb();
let hr: AuthContext;
const none = { params: Promise.resolve({}) };
const p = (id: string) => ({ params: Promise.resolve({ id }) });
const req = (method: string, body?: unknown, origin = APP) =>
  new Request(`${APP}/x`, {
    method,
    headers: { origin },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeAll(async () => {
  await ensureRoles(db);
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
});
beforeEach(() => {
  process.env.APP_URL = APP;
});

describe('review API', () => {
  it('the approver lists, opens, begins, returns, then approves; HR reopens', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = w.evaluationOf(w.staff[0]!.id);
    await fillAndSubmit(db, w, id);
    getSessionUser.mockResolvedValue(w.approverCtx);

    const list = await (await reviews.GET(new Request(`${APP}/api/v1/reviews`), none)).json();
    expect(list.data.map((i: { id: string }) => i.id)).toContain(id);
    const d = (await (await detail.GET(req('GET'), p(id))).json()).data;
    expect(d.canReview).toBe(true);

    const b = (await (await begin.POST(req('POST'), p(id))).json()).data;
    expect(b.status).toBe('UNDER_REVIEW');
    const noReason = await ret.POST(req('POST', { version: b.version }), p(id));
    expect(noReason.status).toBe(400);
    const r = await ret.POST(req('POST', { version: b.version, reason: 'แก้' }), p(id));
    expect(r.status).toBe(200);

    await fillAndSubmit(db, w, id, 4);
    const b2 = (await (await begin.POST(req('POST'), p(id))).json()).data;
    const ok = await approve.POST(req('POST', { version: b2.version }), p(id));
    expect(ok.status).toBe(200);
    const again = await approve.POST(req('POST', { version: b2.version }), p(id));
    expect(again.status).toBe(409);

    const revs = (await (await revisions.GET(req('GET'), p(id))).json()).data;
    expect(revs).toHaveLength(3);
    const r1 = await revision.GET(req('GET'), {
      params: Promise.resolve({ id, revisionNo: '1' }),
    });
    expect((await r1.json()).data.trigger).toBe('SUBMIT');
    for (const bad of ['x', '0', '99', '1.5']) {
      const res = await revision.GET(req('GET'), {
        params: Promise.resolve({ id, revisionNo: bad }),
      });
      expect(res.status).toBe(404);
    }

    getSessionUser.mockResolvedValue(hr);
    const v = (await db.evaluation.findUniqueOrThrow({ where: { id } })).version;
    const ro = await reopen.POST(req('POST', { version: v, reason: 'แก้ชื่อ' }), p(id));
    expect(ro.status).toBe(200);

    const h = await (
      await history.GET(
        new Request(`${APP}/api/v1/evaluations/history?periodId=${w.periodId}`),
        none,
      )
    ).json();
    expect(h.data.map((i: { id: string }) => i.id)).toEqual([id]);
    expect(h.meta.total).toBe(1);
  });

  it('refuses people who are not the assigned approver (Review Focus 2)', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = w.evaluationOf(w.staff[0]!.id);
    await fillAndSubmit(db, w, id);
    const body = { version: 3, reason: 'x' };

    getSessionUser.mockResolvedValue(w.supervisorCtx);
    for (const route of [begin, approve, ret]) {
      expect((await route.POST(req('POST', body), p(id))).status).toBe(403);
    }
    expect((await reviews.GET(new Request(`${APP}/api/v1/reviews`), none)).status).toBe(403);
    expect((await reopen.POST(req('POST', body), p(id))).status).toBe(403);

    const other = await makeActor(db, ['evaluation.view', 'evaluation.approve']);
    getSessionUser.mockResolvedValue({ ...other, dataScope: 'ASSIGNED' });
    expect((await approve.POST(req('POST', body), p(id))).status).toBe(404);
    expect((await detail.GET(req('GET'), p(id))).status).toBe(404);

    getSessionUser.mockResolvedValue({ ...hr, permissions: new Set(['evaluation.view']) });
    expect((await reopen.POST(req('POST', body), p(id))).status).toBe(403);

    getSessionUser.mockResolvedValue(w.approverCtx);
    expect((await approve.POST(req('POST', body, 'https://evil.example'), p(id))).status).toBe(403);
  });
});
