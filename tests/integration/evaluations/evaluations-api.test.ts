import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { ctxFor, ensureRoles, makeActor, testDb } from '../helpers';
import { makeOpenWorld } from './world';

const getSessionUser = vi.fn<() => Promise<AuthContext | null>>();
vi.mock('@/modules/auth/session', () => ({ getSessionUser: () => getSessionUser() }));
vi.mock('@/lib/db', async () => {
  const { createPrismaClient } = await import('@/lib/prisma-client');
  return { prisma: createPrismaClient(process.env.DATABASE_URL) };
});
const my = await import('@/app/api/v1/evaluations/my/route');
const item = await import('@/app/api/v1/evaluations/[id]/route');
const draft = await import('@/app/api/v1/evaluations/[id]/draft/route');
const preview = await import('@/app/api/v1/evaluations/[id]/preview-score/route');
const submit = await import('@/app/api/v1/evaluations/[id]/submit/route');
const photo = await import('@/app/api/v1/evaluations/[id]/photo/route');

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

describe('evaluations API', () => {
  it('the evaluator lists, reads, saves, previews and submits; a second submit is 409 (Review Focus 2)', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = w.evaluationOf(w.staff[0]!.id);
    getSessionUser.mockResolvedValue(w.supervisorCtx);
    const list = await (await my.GET(new Request(`${APP}/api/v1/evaluations/my`), none)).json();
    expect(list.meta.total).toBe(2);
    const form = (await (await item.GET(req('GET'), p(id))).json()).data;
    expect(form).toMatchObject({ editable: true, version: 1 });

    const questions = form.template.sections.flatMap(
      (s: { questions: { id: string; options: { id: string }[] }[] }) => s.questions,
    );
    const half = questions
      .slice(1)
      .map((q: { id: string; options: { id: string }[] }) => ({
        templateQuestionId: q.id,
        optionId: q.options[4]!.id,
      }));
    const summary = { strengths: 'a', improvements: 'b', developmentPlan: 'c' };
    const saved = await draft.PUT(req('PUT', { version: 1, answers: half, summary }), p(id));
    expect(saved.status).toBe(200);
    expect((await saved.json()).data).toMatchObject({ version: 2, status: 'IN_PROGRESS' });

    const pv = (await (await preview.POST(req('POST'), p(id))).json()).data;
    expect(pv.ok).toBe(false);
    const bad = await submit.POST(req('POST', { version: 2 }), p(id));
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.details.issues[0].code).toBe('REQUIRED_UNANSWERED');

    const all = questions.map((q: { id: string; options: { id: string }[] }) => ({
      templateQuestionId: q.id,
      optionId: q.options[4]!.id,
    }));
    expect((await draft.PUT(req('PUT', { version: 2, answers: all, summary }), p(id))).status).toBe(
      200,
    );
    expect((await submit.POST(req('POST', { version: 3 }), p(id))).status).toBe(200);
    expect((await submit.POST(req('POST', { version: 3 }), p(id))).status).toBe(409);
  });

  it('another supervisor gets 404; HR cannot save; edit without submit cannot submit (Review Focus 5)', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = w.evaluationOf(w.staff[0]!.id);
    const stranger = ctxFor(['evaluation.view', 'evaluation.edit', 'evaluation.submit'], {
      userId: (await w.user('คนอื่น', 'SUPERVISOR')).id,
      dataScope: 'ASSIGNED',
    });
    getSessionUser.mockResolvedValue(stranger);
    expect((await item.GET(req('GET'), p(id))).status).toBe(404);
    expect((await draft.PUT(req('PUT', { version: 1, answers: [] }), p(id))).status).toBe(404);
    expect((await photo.GET(req('GET'), p(id))).status).toBe(404);

    getSessionUser.mockResolvedValue(hr);
    expect((await item.GET(req('GET'), p(id))).status).toBe(200);
    expect((await draft.PUT(req('PUT', { version: 1, answers: [] }), p(id))).status).toBe(403);

    getSessionUser.mockResolvedValue({
      ...w.supervisorCtx,
      permissions: new Set(['evaluation.view', 'evaluation.edit']),
    });
    expect((await submit.POST(req('POST', { version: 1 }), p(id))).status).toBe(403);
  });

  it('malformed id → 404; wrong origin → 403', async () => {
    const w = await makeOpenWorld(db, hr);
    getSessionUser.mockResolvedValue(w.supervisorCtx);
    expect((await item.GET(req('GET'), p('abc'))).status).toBe(404);
    expect(
      (
        await draft.PUT(
          req('PUT', { version: 1, answers: [] }, 'http://evil.example'),
          p(w.evaluationOf(w.staff[0]!.id)),
        )
      ).status,
    ).toBe(403);
  });
});
