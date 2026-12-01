import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { updateQuestion } from '@/modules/questions/service';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { archiveVersion, publishVersion } from '@/modules/templates/publish';
import { createTemplate, getTemplate } from '@/modules/templates/templates';
import { createVersion, getVersion, saveDraftContent } from '@/modules/templates/versions';
import { ensureRoles, makeActor, makeBankQuestion, testDb, uniqueCode } from '../helpers';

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
type Layout = {
  title: string;
  weight: string;
  questions: { weight: string; type?: 'RATING' | 'TEXT' | 'YES_NO' }[];
}[];

async function draftWith(layout: Layout, name = 'แบบประเมินพนักงานจัดสินค้า') {
  const t = await createTemplate(db, hr, {
    code: uniqueCode('TP'),
    name: 'ชื่อเดิม',
    departmentIds: [],
    positionIds: [],
  });
  const sections = [];
  for (const s of layout) {
    const questions = [];
    for (const q of s.questions) {
      const bank = await makeBankQuestion(db, { type: q.type });
      questions.push({
        sourceQuestionId: bank.id,
        weight: q.weight,
        ...flags,
        isRequired: q.type !== 'TEXT',
      });
    }
    sections.push({ title: s.title, weight: s.weight, questions });
  }
  const v = await saveDraftContent(db, hr, t.versionId, { version: 1, name, sections });
  return { templateId: t.id, version: v };
}

/** Requirements §4.6 */
const picker: Layout = [
  {
    title: 'Common Competency',
    weight: '30',
    questions: [{ weight: '25' }, { weight: '25' }, { weight: '25' }, { weight: '25' }],
  },
  {
    title: 'Functional Competency',
    weight: '70',
    questions: [
      { weight: '20' },
      { weight: '20' },
      { weight: '15', type: 'YES_NO' },
      { weight: '15' },
      { weight: '15' },
      { weight: '15' },
    ],
  },
];

const issuesOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e as {
      code: string;
      details: { issues: { code: string; sectionId?: string; message: string }[] };
    };
  }
  throw new Error('expected publish to fail');
};

describe('publishVersion', () => {
  it('publishes the §4.6 picker template, syncs the template name and keeps other published versions', async () => {
    const { templateId, version } = await draftWith(picker);
    await publishVersion(db, hr, version.id, { version: version.version });
    const v1 = await getVersion(db, version.id);
    expect(v1).toMatchObject({ status: 'PUBLISHED', publishedBy: expect.any(String) });
    expect(v1.publishedAt).not.toBeNull();
    expect((await getTemplate(db, templateId)).name).toBe('แบบประเมินพนักงานจัดสินค้า');
    expect(
      await db.auditLog.count({ where: { recordId: version.id, action: 'TEMPLATE_PUBLISH' } }),
    ).toBe(1);

    const { id: v2Id } = await createVersion(db, hr, templateId);
    const v2 = await getVersion(db, v2Id);
    await publishVersion(db, hr, v2Id, { version: v2.version });
    expect((await getVersion(db, version.id)).status).toBe('PUBLISHED'); // D-42
    expect((await getVersion(db, v2Id)).status).toBe('PUBLISHED');
  });

  it('rejects 33.3333 × 3 with a message naming the section, accepts 33.3333/33.3333/33.3334 (Review Focus 1)', async () => {
    const bad = await draftWith([
      {
        title: 'หลัก',
        weight: '100',
        questions: [{ weight: '33.3333' }, { weight: '33.3333' }, { weight: '33.3333' }],
      },
    ]);
    const err = await issuesOf(
      publishVersion(db, hr, bad.version.id, { version: bad.version.version }),
    );
    expect(err.code).toBe('VALIDATION');
    expect(err.details.issues[0]).toMatchObject({
      code: 'QUESTION_WEIGHT_SUM',
      sectionId: bad.version.sections[0]!.id,
    });
    expect(err.details.issues[0]!.message).toContain('หลัก');
    expect(err.details.issues[0]!.message).toContain('99.9999');
    expect((await getVersion(db, bad.version.id)).status).toBe('DRAFT');

    const ok = await draftWith([
      {
        title: 'หลัก',
        weight: '100',
        questions: [{ weight: '33.3333' }, { weight: '33.3333' }, { weight: '33.3334' }],
      },
    ]);
    await expect(
      publishVersion(db, hr, ok.version.id, { version: ok.version.version }),
    ).resolves.toBeUndefined();
  });

  it('TEXT-only section at weight 0 publishes; with weight, empty, or no sections it does not (Review Focus 4)', async () => {
    const ok = await draftWith([
      { title: 'หลัก', weight: '100', questions: [{ weight: '100' }] },
      { title: 'ข้อเสนอแนะ', weight: '0', questions: [{ weight: '0', type: 'TEXT' }] },
    ]);
    await expect(
      publishVersion(db, hr, ok.version.id, { version: ok.version.version }),
    ).resolves.toBeUndefined();

    const cases: [Layout, string][] = [
      [
        [
          { title: 'หลัก', weight: '90', questions: [{ weight: '100' }] },
          { title: 'ข้อเสนอแนะ', weight: '10', questions: [{ weight: '0', type: 'TEXT' }] },
        ],
        'TEXT_SECTION_HAS_WEIGHT',
      ],
      [
        [
          { title: 'หลัก', weight: '100', questions: [{ weight: '100' }] },
          { title: 'ว่าง', weight: '0', questions: [] },
        ],
        'EMPTY_SECTION',
      ],
      [[], 'NO_SECTIONS'],
    ];
    for (const [layout, code] of cases) {
      const d = await draftWith(layout);
      const err = await issuesOf(
        publishVersion(db, hr, d.version.id, { version: d.version.version }),
      );
      expect(err.details.issues.map((i) => i.code)).toContain(code);
      expect(err.details.issues.every((i) => /[ก-๙]/.test(i.message))).toBe(true);
    }
  });

  it('stale version → VERSION_CONFLICT; publishing twice or editing afterwards → CONFLICT', async () => {
    const { version } = await draftWith(picker);
    await expect(
      publishVersion(db, hr, version.id, { version: version.version - 1 }),
    ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
    await publishVersion(db, hr, version.id, { version: version.version });
    await expect(
      publishVersion(db, hr, version.id, { version: version.version }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(
      saveDraftContent(db, hr, version.id, {
        version: version.version + 1,
        name: 'x',
        sections: [],
      }),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });

  it('a published version does not change when its bank questions are edited (Review Focus 3)', async () => {
    const { version } = await draftWith(picker);
    await publishVersion(db, hr, version.id, { version: version.version });
    const before = await getVersion(db, version.id);
    const src = before.sections[0]!.questions[0]!;
    await updateQuestion(db, hr, src.sourceQuestionId!, {
      version: 1,
      title: 'เปลี่ยนแล้ว',
      options: [
        { valueLabel: '1', score: '10' },
        { valueLabel: '2', score: '100' },
      ],
    });
    const after = await getVersion(db, version.id);
    const strip = (v: typeof before) =>
      JSON.stringify(
        v.sections.map((s) => s.questions.map((q) => ({ ...q, currentRevision: null }))),
      );
    expect(strip(after)).toBe(strip(before));
    expect(after.sections[0]!.questions[0]!.currentRevision).toBe(2);
  });
});

describe('archiveVersion', () => {
  it('archives a published version once; a new version can still be created afterwards', async () => {
    const { templateId, version } = await draftWith(picker);
    await expect(
      archiveVersion(db, hr, version.id, { version: version.version }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await publishVersion(db, hr, version.id, { version: version.version });
    const published = await getVersion(db, version.id);
    await archiveVersion(db, hr, version.id, { version: published.version });
    expect((await getVersion(db, version.id)).status).toBe('ARCHIVED');
    expect(
      await db.auditLog.count({ where: { recordId: version.id, action: 'TEMPLATE_ARCHIVE' } }),
    ).toBe(1);
    await expect(
      archiveVersion(db, hr, version.id, { version: (await getVersion(db, version.id)).version }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    const { id } = await createVersion(db, hr, templateId);
    expect((await getVersion(db, id)).sections).toHaveLength(2);
  });
});
