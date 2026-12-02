import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import {
  ensureRoles,
  makeActor,
  makeBankQuestion,
  makePublishedTemplate,
  testDb,
  uniqueCode,
} from '../helpers';

const getSessionUser = vi.fn<() => Promise<AuthContext | null>>();
vi.mock('@/modules/auth/session', () => ({ getSessionUser: () => getSessionUser() }));
vi.mock('@/lib/db', async () => {
  const { createPrismaClient } = await import('@/lib/prisma-client');
  return { prisma: createPrismaClient(process.env.DATABASE_URL) };
});
const list = await import('@/app/api/v1/templates/route');
const item = await import('@/app/api/v1/templates/[id]/route');
const dup = await import('@/app/api/v1/templates/[id]/duplicate/route');
const versions = await import('@/app/api/v1/templates/[id]/versions/route');
const version = await import('@/app/api/v1/template-versions/[id]/route');
const content = await import('@/app/api/v1/template-versions/[id]/content/route');
const publish = await import('@/app/api/v1/template-versions/[id]/publish/route');
const archive = await import('@/app/api/v1/template-versions/[id]/archive/route');

const APP = 'http://localhost:3000';
const db = testDb();
const actors: Record<string, AuthContext> = {};
const none = { params: Promise.resolve({}) };
const p = (id: string) => ({ params: Promise.resolve({ id }) });
const req = (method: string, body?: unknown, origin = APP) =>
  new Request(`${APP}/x`, {
    method,
    headers: { origin },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const flags = {
  isRequired: true,
  unansweredPolicy: 'EXCLUDE',
  allowNa: false,
  requireNaReason: false,
  requireComment: false,
};

beforeAll(async () => {
  await ensureRoles(db);
  for (const r of DEFAULT_ROLES) actors[r.code] = await makeActor(db, r.permissions);
});
beforeEach(() => {
  process.env.APP_URL = APP;
  getSessionUser.mockResolvedValue(actors.HR_ADMIN!);
});

const create = async () => {
  const res = await list.POST(
    req('POST', {
      code: uniqueCode('API'),
      name: 'แบบประเมิน API',
      departmentIds: [],
      positionIds: [],
    }),
    none,
  );
  expect(res.status).toBe(201);
  return (await res.json()) as { id: string; versionId: string };
};

describe('templates API', () => {
  it('creates, reads and lists a template', async () => {
    const { id, versionId } = await create();
    const detail = await (await item.GET(req('GET'), p(id))).json();
    expect(detail.data.versions[0]).toMatchObject({ id: versionId, status: 'DRAFT' });
    const listed = await (
      await list.GET(new Request(`${APP}/api/v1/templates?search=${detail.data.code}`), none)
    ).json();
    expect(listed.data.map((t: { id: string }) => t.id)).toEqual([id]);
    expect(listed.meta.total).toBe(1);
  });

  it('a supervisor gets 403 on every route', async () => {
    const pub = await makePublishedTemplate(db);
    getSessionUser.mockResolvedValue(actors.SUPERVISOR!);
    const id = pub.template.id;
    const vid = pub.version.id;
    const statuses = [
      (await list.GET(new Request(`${APP}/api/v1/templates`), none)).status,
      (await list.POST(req('POST', {}), none)).status,
      (await item.GET(req('GET'), p(id))).status,
      (await item.PATCH(req('PATCH', {}), p(id))).status,
      (await item.DELETE(req('DELETE'), p(id))).status,
      (await dup.POST(req('POST'), p(id))).status,
      (await versions.POST(req('POST'), p(id))).status,
      (await version.GET(req('GET'), p(vid))).status,
      (await version.DELETE(req('DELETE'), p(vid))).status,
      (await content.PUT(req('PUT', {}), p(vid))).status,
      (await publish.POST(req('POST', {}), p(vid))).status,
      (await archive.POST(req('POST', {}), p(vid))).status,
    ];
    expect(statuses.every((s) => s === 403)).toBe(true);
  });

  it('malformed id → 404; wrong origin → 403', async () => {
    expect((await version.GET(req('GET'), p('abc'))).status).toBe(404);
    expect((await list.POST(req('POST', {}, 'http://evil.example'), none)).status).toBe(403);
  });

  it('saves content, reports publish issues on GET, and publishes once valid', async () => {
    const { versionId } = await create();
    const q = await makeBankQuestion(db);
    const invalid = await content.PUT(
      req('PUT', { version: 1, name: '', sections: [] }),
      p(versionId),
    );
    expect(invalid.status).toBe(400);
    expect((await invalid.json()).error.details.name).toBeDefined();

    const half = {
      version: 1,
      name: 'v1',
      sections: [
        {
          title: 'หลัก',
          weight: '100',
          questions: [{ sourceQuestionId: q.id, weight: '50', ...flags }],
        },
      ],
    };
    const saved = await content.PUT(req('PUT', half), p(versionId));
    expect(saved.status).toBe(200);
    const savedBody = await saved.json();
    expect(savedBody.data.issues.map((i: { code: string }) => i.code)).toEqual([
      'QUESTION_WEIGHT_SUM',
    ]);

    const bad = await publish.POST(req('POST', { version: savedBody.data.version }), p(versionId));
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.details.issues[0].code).toBe('QUESTION_WEIGHT_SUM');

    const tqId = savedBody.data.sections[0].questions[0].id;
    const fixed = await content.PUT(
      req('PUT', {
        ...half,
        version: savedBody.data.version,
        sections: [{ ...half.sections[0], questions: [{ id: tqId, weight: '100', ...flags }] }],
      }),
      p(versionId),
    );
    const fixedBody = await fixed.json();
    expect(fixedBody.data.issues).toEqual([]);

    getSessionUser.mockResolvedValue(await makeActor(db, ['template.view', 'template.edit']));
    expect(
      (await publish.POST(req('POST', { version: fixedBody.data.version }), p(versionId))).status,
    ).toBe(403);
    getSessionUser.mockResolvedValue(actors.HR_ADMIN!);
    expect(
      (await publish.POST(req('POST', { version: fixedBody.data.version }), p(versionId))).status,
    ).toBe(204);
    const after = await (await version.GET(req('GET'), p(versionId))).json();
    expect(after.data).toMatchObject({ status: 'PUBLISHED', issues: [] });
    expect(
      (await archive.POST(req('POST', { version: after.data.version }), p(versionId))).status,
    ).toBe(204);
  });

  it('new version, delete draft, duplicate and delete template', async () => {
    const pub = await makePublishedTemplate(db);
    const created = await versions.POST(req('POST'), p(pub.template.id));
    expect(created.status).toBe(201);
    const { id: draftId } = await created.json();
    expect((await versions.POST(req('POST'), p(pub.template.id))).status).toBe(409);
    expect((await version.DELETE(req('DELETE'), p(draftId))).status).toBe(204);
    expect((await item.DELETE(req('DELETE'), p(pub.template.id))).status).toBe(409);

    const copy = await dup.POST(req('POST'), p(pub.template.id));
    expect(copy.status).toBe(201);
    const { id: copyId } = await copy.json();
    expect((await item.DELETE(req('DELETE'), p(copyId))).status).toBe(204);
  });
});
