import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { createTemplate } from '@/modules/templates/templates';
import { ensureRoles, makeActor, testDb, uniqueCode } from '../helpers';
import { makeWorld } from '../assignments/world';

const getSessionUser = vi.fn<() => Promise<AuthContext | null>>();
vi.mock('@/modules/auth/session', () => ({ getSessionUser: () => getSessionUser() }));
vi.mock('@/lib/db', async () => {
  const { createPrismaClient } = await import('@/lib/prisma-client');
  return { prisma: createPrismaClient(process.env.DATABASE_URL) };
});
const periods = await import('@/app/api/v1/periods/route');
const period = await import('@/app/api/v1/periods/[id]/route');
const rules = await import('@/app/api/v1/periods/[id]/rules/route');
const participants = await import('@/app/api/v1/periods/[id]/participants/route');
const participant = await import('@/app/api/v1/periods/[id]/participants/[employeeId]/route');
const auto = await import('@/app/api/v1/periods/[id]/auto-assign/route');
const readiness = await import('@/app/api/v1/periods/[id]/readiness/route');
const open = await import('@/app/api/v1/periods/[id]/open/route');
const close = await import('@/app/api/v1/periods/[id]/close/route');
const reopen = await import('@/app/api/v1/periods/[id]/reopen/route');
const archive = await import('@/app/api/v1/periods/[id]/archive/route');
const extend = await import('@/app/api/v1/periods/[id]/extend/route');
const assignments = await import('@/app/api/v1/assignments/route');
const bulk = await import('@/app/api/v1/assignments/bulk/route');
const assignment = await import('@/app/api/v1/assignments/[id]/route');
const cancel = await import('@/app/api/v1/assignments/[id]/cancel/route');
const evaluators = await import('@/app/api/v1/lookups/evaluators/route');
const versions = await import('@/app/api/v1/lookups/template-versions/route');

const APP = 'http://localhost:3000';
const db = testDb();
const actors: Record<string, AuthContext> = {};
const none = { params: Promise.resolve({}) };
const p = (id: string, extra: Record<string, string> = {}) => ({
  params: Promise.resolve({ id, ...extra }),
});
const req = (method: string, body?: unknown, origin = APP) =>
  new Request(`${APP}/x`, {
    method,
    headers: { origin },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const get = (path: string) => new Request(`${APP}${path}`);
const body = () => ({
  code: uniqueCode('API'),
  name: 'Annual 2026',
  year: 2026,
  performanceStart: '2026-01-01',
  performanceEnd: '2026-12-31',
  openDate: '2026-12-01',
  dueDate: '2026-12-15',
  approvalDueDate: '2026-12-31',
});

beforeAll(async () => {
  await ensureRoles(db);
  for (const r of DEFAULT_ROLES) actors[r.code] = await makeActor(db, r.permissions);
});
beforeEach(() => {
  process.env.APP_URL = APP;
  getSessionUser.mockResolvedValue(actors.HR_ADMIN!);
});

describe('periods API', () => {
  it('creates and reads a period; malformed id → 404; wrong origin → 403', async () => {
    const res = await periods.POST(req('POST', body()), none);
    expect(res.status).toBe(201);
    const { id } = await res.json();
    expect((await (await period.GET(get('/x'), p(id))).json()).data.status).toBe('DRAFT');
    expect((await period.GET(get('/x'), p('abc'))).status).toBe(404);
    expect((await periods.POST(req('POST', body(), 'http://evil.example'), none)).status).toBe(403);
  });

  it('a supervisor gets 403 everywhere', async () => {
    const w = await makeWorld(db, actors.HR_ADMIN!);
    getSessionUser.mockResolvedValue(actors.SUPERVISOR!);
    const id = w.periodId;
    const e = w.staff[0]!.id;
    const statuses = [
      (await periods.GET(get('/api/v1/periods'), none)).status,
      (await periods.POST(req('POST', body()), none)).status,
      (await period.GET(get('/x'), p(id))).status,
      (await period.PATCH(req('PATCH', {}), p(id))).status,
      (await period.DELETE(req('DELETE'), p(id))).status,
      (await rules.GET(get('/x'), p(id))).status,
      (await rules.PUT(req('PUT', {}), p(id))).status,
      (await participants.GET(get('/x'), p(id))).status,
      (await participants.POST(req('POST', {}), p(id))).status,
      (await participant.DELETE(req('DELETE'), { params: Promise.resolve({ id, employeeId: e }) }))
        .status,
      (await auto.POST(req('POST', {}), p(id))).status,
      (await readiness.GET(get('/x'), p(id))).status,
      (await open.POST(req('POST', {}), p(id))).status,
      (await close.POST(req('POST', {}), p(id))).status,
      (await reopen.POST(req('POST', {}), p(id))).status,
      (await archive.POST(req('POST', {}), p(id))).status,
      (await extend.POST(req('POST', {}), p(id))).status,
      (await assignments.GET(get('/api/v1/assignments'), none)).status,
      (await assignments.POST(req('POST', {}), none)).status,
      (await bulk.POST(req('POST', {}), none)).status,
      (await assignment.PATCH(req('PATCH', {}), p(id))).status,
      (await cancel.POST(req('POST', {}), p(id))).status,
      (await evaluators.GET(get('/x'), none)).status,
      (await versions.GET(get('/x'), none)).status,
    ];
    expect(statuses.every((s) => s === 403)).toBe(true);
  });

  it('open is refused with details.issues until ready, needs period.manage, then opens', async () => {
    const w = await makeWorld(db, actors.HR_ADMIN!);
    const id = w.periodId;
    expect(
      (await participants.POST(req('POST', { employeeIds: [w.staff[0]!.id] }), p(id))).status,
    ).toBe(200);
    const version = async () => (await (await period.GET(get('/x'), p(id))).json()).data.version;
    const notReady = await open.POST(req('POST', { version: await version() }), p(id));
    expect(notReady.status).toBe(400);
    expect((await notReady.json()).error.details.issues[0].code).toBe('NOT_ASSIGNED');
    const r = await (await readiness.GET(get('/x'), p(id))).json();
    expect(r.data.ready).toBe(false);

    const autoRes = await auto.POST(req('POST', {}), p(id));
    expect((await autoRes.json()).data).toMatchObject({ created: 1, skipped: [] });

    getSessionUser.mockResolvedValue(await makeActor(db, ['period.view', 'period.edit']));
    expect((await open.POST(req('POST', { version: await version() }), p(id))).status).toBe(403);
    getSessionUser.mockResolvedValue(actors.HR_ADMIN!);
    expect((await open.POST(req('POST', { version: await version() }), p(id))).status).toBe(204);
  });

  it('assignment cancel needs assignment.manage; lookups list evaluators and published versions only', async () => {
    const w = await makeWorld(db, actors.HR_ADMIN!);
    const created = await assignments.POST(
      req('POST', {
        periodId: w.periodId,
        employeeId: w.staff[0]!.id,
        evaluatorUserId: w.supervisor.id,
      }),
      none,
    );
    expect(created.status).toBe(201);
    const { id } = await created.json();
    getSessionUser.mockResolvedValue(
      await makeActor(db, ['assignment.view', 'assignment.create', 'assignment.edit']),
    );
    expect((await cancel.POST(req('POST', { version: 1, reason: 'x' }), p(id))).status).toBe(403);
    getSessionUser.mockResolvedValue(actors.HR_ADMIN!);
    expect((await cancel.POST(req('POST', { version: 1, reason: 'ลาออก' }), p(id))).status).toBe(
      204,
    );

    const ev = (await (await evaluators.GET(get('/x'), none)).json()).data.map(
      (u: { id: string }) => u.id,
    );
    expect(ev).toContain(w.supervisor.id);
    expect(ev).not.toContain(w.approver.id);
    const draft = await createTemplate(db, actors.HR_ADMIN!, {
      code: uniqueCode('LV'),
      name: 'ร่าง',
      departmentIds: [],
      positionIds: [],
    });
    const tv = (await (await versions.GET(get('/x'), none)).json()).data.map(
      (v: { id: string }) => v.id,
    );
    expect(tv).toContain(w.tpl.version.id);
    expect(tv).not.toContain(draft.versionId);
  });
});
