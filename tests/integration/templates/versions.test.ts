import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { updateQuestion } from '@/modules/questions/service';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { createTemplate } from '@/modules/templates/templates';
import {
  createVersion,
  deleteDraft,
  getVersion,
  saveDraftContent,
} from '@/modules/templates/versions';
import {
  ensureRoles,
  makeActor,
  makeBankQuestion,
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

const flags = {
  isRequired: true,
  unansweredPolicy: 'EXCLUDE',
  allowNa: false,
  requireNaReason: false,
  requireComment: false,
};
const fromBank = (sourceQuestionId: string, weight: string, o: Record<string, unknown> = {}) => ({
  sourceQuestionId,
  weight,
  ...flags,
  ...o,
});
const keep = (id: string, weight: string, o: Record<string, unknown> = {}) => ({
  id,
  weight,
  ...flags,
  ...o,
});
const newDraft = async () =>
  createTemplate(db, hr, {
    code: uniqueCode('TV'),
    name: 'แบบประเมินพนักงานจัดสินค้า',
    departmentIds: [],
    positionIds: [],
  });

describe('saveDraftContent', () => {
  it('saves sections and bank snapshots in the given order, bumps version and audits', async () => {
    const [q1, q2, q3] = [
      await makeBankQuestion(db),
      await makeBankQuestion(db),
      await makeBankQuestion(db, { type: 'YES_NO' }),
    ];
    const { versionId } = await newDraft();
    const v = await saveDraftContent(db, hr, versionId, {
      version: 1,
      name: 'แบบประเมิน v1',
      evaluatorInstructions: 'ประเมินตามพฤติกรรมจริง',
      sections: [
        {
          title: 'Common Competency',
          weight: '30',
          questions: [fromBank(q2.id, '50', { guidance: 'ดูจากงานประจำวัน' }), fromBank(q1.id, '50')],
        },
        { title: 'Functional Competency', weight: '70', questions: [fromBank(q3.id, '100')] },
      ],
    });
    expect(v.version).toBe(2);
    expect(v).toMatchObject({ name: 'แบบประเมิน v1', evaluatorInstructions: 'ประเมินตามพฤติกรรมจริง' });
    expect(
      v.sections.map((s) => [s.title, s.weight, s.questions.map((q) => q.sourceQuestionId)]),
    ).toEqual([
      ['Common Competency', '30', [q2.id, q1.id]],
      ['Functional Competency', '70', [q3.id]],
    ]);
    const first = v.sections[0]!.questions[0]!;
    expect(first).toMatchObject({
      code: q2.code,
      title: q2.title,
      categoryName: 'Common Competency',
      type: 'RATING',
      guidance: 'ดูจากงานประจำวัน',
      sourceQuestionRevision: 1,
      currentRevision: 1,
      sourceActive: true,
    });
    expect(first.options.map((o) => o.score)).toEqual(['20', '50', '80', '90', '100']);
    expect(v.sections[1]!.questions[0]!.config).toEqual({ yesScore: '100', noScore: '0' });
    expect(
      await db.auditLog.count({
        where: { recordId: versionId, action: 'TEMPLATE_VERSION_UPDATE' },
      }),
    ).toBe(1);
  });

  it('keeps existing snapshots when questions move between sections (Review Focus 3)', async () => {
    const [q1, q2] = [await makeBankQuestion(db), await makeBankQuestion(db)];
    const { versionId } = await newDraft();
    const v1 = await saveDraftContent(db, hr, versionId, {
      version: 1,
      name: 'A',
      sections: [
        { title: 'S1', weight: '50', questions: [fromBank(q1.id, '100')] },
        { title: 'S2', weight: '50', questions: [fromBank(q2.id, '100')] },
      ],
    });
    await updateQuestion(db, hr, q1.id, { version: 1, title: 'หัวข้อใหม่ใน Bank' });
    const [a, b] = [v1.sections[0]!.questions[0]!, v1.sections[1]!.questions[0]!];
    const v2 = await saveDraftContent(db, hr, versionId, {
      version: 2,
      name: 'A',
      sections: [{ title: 'รวม', weight: '100', questions: [keep(b.id, '40'), keep(a.id, '60')] }],
    });
    expect(v2.sections).toHaveLength(1);
    const moved = v2.sections[0]!.questions;
    expect(moved.map((q) => [q.sourceQuestionId, q.title, q.weight])).toEqual([
      [q2.id, q2.title, '40'],
      [q1.id, 'ความรับผิดชอบ', '60'],
    ]);
    expect(moved[1]).toMatchObject({ sourceQuestionRevision: 1, currentRevision: 2 });
    expect(moved[1]!.options).toHaveLength(5);

    const v3 = await saveDraftContent(db, hr, versionId, {
      version: 3,
      name: 'A',
      sections: [
        {
          title: 'รวม',
          weight: '100',
          questions: [
            keep(moved[0]!.id, '40'),
            keep(moved[1]!.id, '60', { refresh: true, guidance: 'คงไว้' }),
          ],
        },
      ],
    });
    expect(v3.sections[0]!.questions[1]).toMatchObject({
      title: 'หัวข้อใหม่ใน Bank',
      sourceQuestionRevision: 2,
      currentRevision: 2,
      weight: '60',
      guidance: 'คงไว้',
    });
  });

  it('rejects a stale version and leaves content unchanged (Review Focus 2)', async () => {
    const q = await makeBankQuestion(db);
    const { versionId } = await newDraft();
    await saveDraftContent(db, hr, versionId, {
      version: 1,
      name: 'A',
      sections: [{ title: 'S', weight: '100', questions: [fromBank(q.id, '100')] }],
    });
    await expect(
      saveDraftContent(db, hr, versionId, { version: 1, name: 'B', sections: [] }),
    ).rejects.toMatchObject({
      code: 'VERSION_CONFLICT',
    });
    const v = await getVersion(db, versionId);
    expect(v).toMatchObject({ name: 'A', version: 2 });
    expect(v.sections).toHaveLength(1);
  });

  it('refuses to edit a published version, at the service and in the database (Review Focus 2)', async () => {
    const pub = await makePublishedTemplate(db);
    await expect(
      saveDraftContent(db, hr, pub.version.id, {
        version: pub.version.version,
        name: 'X',
        sections: [],
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(
      db.templateSection.create({
        data: { templateVersionId: pub.version.id, sortOrder: 9, title: 'แอบเพิ่ม', weight: 0 },
      }),
    ).rejects.toThrow();
  });

  describe('Review Focus 5 — invalid questions', () => {
    it('rejects the same bank question twice', async () => {
      const q = await makeBankQuestion(db);
      const { versionId } = await newDraft();
      await expect(
        saveDraftContent(db, hr, versionId, {
          version: 1,
          name: 'A',
          sections: [
            { title: 'S1', weight: '50', questions: [fromBank(q.id, '100')] },
            { title: 'S2', weight: '50', questions: [fromBank(q.id, '100')] },
          ],
        }),
      ).rejects.toMatchObject({
        code: 'VALIDATION',
        details: { 'sections.1.questions.0.sourceQuestionId': expect.any(Array) },
      });
    });

    it('rejects adding an inactive question but keeps one already in the draft', async () => {
      const q = await makeBankQuestion(db);
      const inactive = await makeBankQuestion(db, { isActive: false });
      const { versionId } = await newDraft();
      await expect(
        saveDraftContent(db, hr, versionId, {
          version: 1,
          name: 'A',
          sections: [{ title: 'S', weight: '100', questions: [fromBank(inactive.id, '100')] }],
        }),
      ).rejects.toMatchObject({
        code: 'VALIDATION',
        details: { 'sections.0.questions.0.sourceQuestionId': expect.any(Array) },
      });

      const v = await saveDraftContent(db, hr, versionId, {
        version: 1,
        name: 'A',
        sections: [{ title: 'S', weight: '100', questions: [fromBank(q.id, '100')] }],
      });
      await db.question.update({ where: { id: q.id }, data: { isActive: false } });
      const again = await saveDraftContent(db, hr, versionId, {
        version: 2,
        name: 'A',
        sections: [
          { title: 'S', weight: '100', questions: [keep(v.sections[0]!.questions[0]!.id, '100')] },
        ],
      });
      expect(again.sections[0]!.questions[0]!.sourceActive).toBe(false);
    });

    it('rejects a template question id that belongs to another version', async () => {
      const pub = await makePublishedTemplate(db);
      const { versionId } = await newDraft();
      await expect(
        saveDraftContent(db, hr, versionId, {
          version: 1,
          name: 'A',
          sections: [{ title: 'S', weight: '100', questions: [keep(pub.questions[0]!.id, '100')] }],
        }),
      ).rejects.toMatchObject({
        code: 'VALIDATION',
        details: { 'sections.0.questions.0.id': expect.any(Array) },
      });
    });

    it('rejects conflicting flags with a positional path; forces TEXT weight to 0', async () => {
      const [q, t] = [await makeBankQuestion(db), await makeBankQuestion(db, { type: 'TEXT' })];
      const { versionId } = await newDraft();
      await expect(
        saveDraftContent(db, hr, versionId, {
          version: 1,
          name: 'A',
          sections: [
            {
              title: 'S',
              weight: '100',
              questions: [fromBank(q.id, '100', { isRequired: true, unansweredPolicy: 'ZERO' })],
            },
          ],
        }),
      ).rejects.toMatchObject({
        code: 'VALIDATION',
        details: { 'sections.0.questions.0.unansweredPolicy': expect.any(Array) },
      });

      const v = await saveDraftContent(db, hr, versionId, {
        version: 1,
        name: 'A',
        sections: [
          {
            title: 'ข้อเสนอแนะ',
            weight: '0',
            questions: [fromBank(t.id, '50', { isRequired: false })],
          },
        ],
      });
      expect(v.sections[0]!.questions[0]!.weight).toBe('0');
    });
  });
});

describe('createVersion / deleteDraft', () => {
  it('copies the latest version into a new draft and refuses a second draft', async () => {
    const pub = await makePublishedTemplate(db);
    const { id } = await createVersion(db, hr, pub.template.id);
    const v = await getVersion(db, id);
    expect(v).toMatchObject({ versionNo: 2, status: 'DRAFT', name: pub.version.name });
    expect(v.sections.map((s) => [s.title, s.weight, s.questions.length])).toEqual([
      ['Common', '40', 1],
      ['Functional', '60', 2],
    ]);
    await expect(createVersion(db, hr, pub.template.id)).rejects.toMatchObject({
      code: 'CONFLICT',
      message: expect.stringContaining('มีเวอร์ชันร่างอยู่แล้ว'),
    });
    expect(
      await db.auditLog.count({ where: { recordId: id, action: 'TEMPLATE_VERSION_CREATE' } }),
    ).toBe(1);
  });

  it('refuses to delete the only version of a template (final review I1)', async () => {
    const { id, versionId } = await newDraft();
    await expect(deleteDraft(db, hr, versionId)).rejects.toMatchObject({
      code: 'CONFLICT',
      message: expect.stringContaining('ลบแบบประเมิน'),
    });
    expect(await db.templateVersion.count({ where: { templateId: id } })).toBe(1);
  });

  it('deletes a draft but not a published version', async () => {
    const pub = await makePublishedTemplate(db);
    const { id } = await createVersion(db, hr, pub.template.id);
    await deleteDraft(db, hr, id);
    expect(await db.templateVersion.findUnique({ where: { id } })).toBeNull();
    expect(
      await db.auditLog.count({ where: { recordId: id, action: 'TEMPLATE_VERSION_DELETE' } }),
    ).toBe(1);
    await expect(deleteDraft(db, hr, pub.version.id)).rejects.toMatchObject({ code: 'CONFLICT' });
  });
});
