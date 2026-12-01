import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import {
  createTemplate,
  deleteTemplate,
  duplicateTemplate,
  getTemplate,
  listTemplates,
  listTemplatesQuery,
  updateTemplate,
} from '@/modules/templates/templates';
import {
  ensureRoles,
  makeActor,
  makeEmployee,
  makePublishedTemplate,
  testDb,
  uniqueCode,
} from '../helpers';

const db = testDb();
let hr: AuthContext;

beforeAll(async () => {
  await ensureRoles(db);
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
});
afterAll(async () => {
  await db.$disconnect();
});

const input = (o: Record<string, unknown> = {}) => ({
  code: uniqueCode('TPL'),
  name: 'แบบประเมินพนักงานจัดสินค้า',
  description: 'สำหรับ Picker',
  departmentIds: [],
  positionIds: [],
  ...o,
});

describe('template service', () => {
  it('creates a template with an empty Version 1 draft and an audit row', async () => {
    const { id, versionId } = await createTemplate(db, hr, input());
    const t = await getTemplate(db, id);
    expect(t.versions).toEqual([
      expect.objectContaining({ id: versionId, versionNo: 1, status: 'DRAFT' }),
    ]);
    const v = await db.templateVersion.findUniqueOrThrow({
      where: { id: versionId },
      include: { sections: true },
    });
    expect(v).toMatchObject({
      name: 'แบบประเมินพนักงานจัดสินค้า',
      description: 'สำหรับ Picker',
      sections: [],
    });
    expect(await db.auditLog.count({ where: { recordId: id, action: 'TEMPLATE_CREATE' } })).toBe(1);
  });

  it('rejects a duplicate code (any case) and unknown departments', async () => {
    const c = uniqueCode('DUP');
    await createTemplate(db, hr, input({ code: c }));
    await expect(createTemplate(db, hr, input({ code: c.toLowerCase() }))).rejects.toMatchObject({
      code: 'CONFLICT',
      details: { code: expect.any(Array) },
    });
    await expect(
      createTemplate(db, hr, input({ departmentIds: ['0190a0b0-0000-7000-8000-000000000999'] })),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('changing isActive requires template.delete; a stale updatedAt is a version conflict', async () => {
    const { id } = await createTemplate(db, hr, input());
    const t = await getTemplate(db, id);
    const editor = await makeActor(db, ['template.view', 'template.edit']);
    await expect(
      updateTemplate(db, editor, id, { updatedAt: t.updatedAt, isActive: false }),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await updateTemplate(db, hr, id, { updatedAt: t.updatedAt, isActive: false });
    expect((await getTemplate(db, id)).isActive).toBe(false);
    await expect(
      updateTemplate(db, hr, id, { updatedAt: t.updatedAt, isActive: true }),
    ).rejects.toMatchObject({
      code: 'VERSION_CONFLICT',
    });
    expect(await db.auditLog.count({ where: { recordId: id, action: 'TEMPLATE_UPDATE' } })).toBe(1);
  });

  it('filters by department including general templates; reports latest version and published count', async () => {
    const [a, b] = [await makeEmployee(db), await makeEmployee(db)];
    const tag = uniqueCode('F');
    const forA = await createTemplate(
      db,
      hr,
      input({ name: `${tag} A`, departmentIds: [a.departmentId] }),
    );
    await createTemplate(db, hr, input({ name: `${tag} B`, departmentIds: [b.departmentId] }));
    const general = await createTemplate(db, hr, input({ name: `${tag} ทั่วไป` }));
    const { items } = await listTemplates(db, { search: tag, departmentId: a.departmentId });
    expect(items.map((i) => i.id).sort()).toEqual([forA.id, general.id].sort());
    expect(items[0]!.latest).toMatchObject({ versionNo: 1, status: 'DRAFT' });
    expect(items[0]!.publishedCount).toBe(0);

    const pub = await makePublishedTemplate(db, { name: `${tag} pub` });
    const pubItem = (await listTemplates(db, { search: `${tag} pub` })).items[0]!;
    expect(pubItem).toMatchObject({
      id: pub.template.id,
      publishedCount: 1,
      latest: { status: 'PUBLISHED' },
    });
    await expect(
      listTemplates(db, listTemplatesQuery.parse({ active: 'true' })),
    ).resolves.toBeDefined();
  });

  it('deletes a never-published template; refuses one with a published version', async () => {
    const { id, versionId } = await createTemplate(db, hr, input());
    await deleteTemplate(db, hr, id);
    expect(await db.evaluationTemplate.findUnique({ where: { id } })).toBeNull();
    expect(await db.templateVersion.findUnique({ where: { id: versionId } })).toBeNull();
    expect(await db.auditLog.count({ where: { recordId: id, action: 'TEMPLATE_DELETE' } })).toBe(1);

    const pub = await makePublishedTemplate(db);
    await expect(deleteTemplate(db, hr, pub.template.id)).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });

  it('duplicates the latest version content into a new template with a -COPY code', async () => {
    const pub = await makePublishedTemplate(db, { name: 'ก'.repeat(200) });
    const emp = await makeEmployee(db);
    await db.templateDepartment.create({
      data: { templateId: pub.template.id, departmentId: emp.departmentId },
    });
    const { id, versionId } = await duplicateTemplate(db, hr, pub.template.id);
    const t = await getTemplate(db, id);
    expect(t.code).toBe(`${pub.template.code}-COPY`);
    expect(t.name.length).toBeLessThanOrEqual(200);
    expect(t.name.endsWith(' (สำเนา)')).toBe(true);
    expect(t.departmentIds).toEqual([emp.departmentId]);
    expect(t.versions).toEqual([
      expect.objectContaining({ id: versionId, versionNo: 1, status: 'DRAFT' }),
    ]);

    const sections = await db.templateSection.findMany({
      where: { templateVersionId: versionId },
      orderBy: { sortOrder: 'asc' },
      include: { questions: { orderBy: { sortOrder: 'asc' }, include: { options: true } } },
    });
    expect(sections.map((s) => [s.title, s.weight.toString(), s.questions.length])).toEqual([
      ['Common', '40', 1],
      ['Functional', '60', 2],
    ]);
    const copied = sections.flatMap((s) => s.questions);
    expect(
      copied.map((q) => [
        q.sourceQuestionId,
        q.sourceQuestionRevision,
        q.weight.toString(),
        q.options.length,
      ]),
    ).toEqual(
      pub.questions.map((q) => [
        q.sourceQuestionId,
        q.sourceQuestionRevision,
        q.weight.toString(),
        5,
      ]),
    );
    const audit = await db.auditLog.findFirstOrThrow({
      where: { recordId: id, action: 'TEMPLATE_DUPLICATE' },
    });
    expect(audit.newValue).toMatchObject({ sourceId: pub.template.id });
  });
});
