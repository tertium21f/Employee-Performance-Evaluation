import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cancelAssignment } from '@/modules/assignments/service';
import { saveDraft } from '@/modules/evaluations/draft';
import { closePeriod } from '@/modules/periods/lifecycle';
import { getPeriod } from '@/modules/periods/periods';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { ensureRoles, makeActor, makePublishedTemplate, testDb } from '../helpers';
import { makeOpenWorld } from './world';

const db = testDb();
let hr: AuthContext;

beforeAll(async () => {
  await ensureRoles(db);
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
});
afterAll(async () => {
  await db.$disconnect();
});

async function setup() {
  const w = await makeOpenWorld(db, hr);
  const id = w.evaluationOf(w.staff[0]!.id);
  const e = await db.evaluation.findUniqueOrThrow({ where: { id }, include: { assignment: true } });
  const questions = await db.templateQuestion.findMany({
    where: { section: { templateVersionId: e.assignment.templateVersionId } },
    orderBy: [{ section: { sortOrder: 'asc' } }, { sortOrder: 'asc' }],
    include: { options: { orderBy: { sortOrder: 'asc' } } },
  });
  return { w, id, q: questions };
}
const answers = (id: string) => db.evaluationAnswer.findMany({ where: { evaluationId: id } });

describe('saveDraft', () => {
  it('first save starts the evaluation; later saves update and drop cleared answers', async () => {
    const { w, id, q } = await setup();
    const r = await saveDraft(db, w.supervisorCtx, id, {
      version: 1,
      answers: [
        { templateQuestionId: q[0]!.id, optionId: q[0]!.options[4]!.id, comment: 'รับผิดชอบดี' },
        { templateQuestionId: q[1]!.id, isNa: true, naReason: 'ยังไม่มีงานลักษณะนี้' },
      ],
      summary: { strengths: 'ตรงต่อเวลา' },
    });
    expect(r).toMatchObject({ version: 2, status: 'IN_PROGRESS' });
    const e = await db.evaluation.findUniqueOrThrow({ where: { id } });
    expect(e).toMatchObject({ status: 'IN_PROGRESS', strengths: 'ตรงต่อเวลา' });
    expect(e.startedAt).not.toBeNull();
    expect(e.lastSavedAt).not.toBeNull();
    expect(
      await db.evaluationStatusHistory.count({
        where: { evaluationId: id, fromStatus: 'PENDING', toStatus: 'IN_PROGRESS' },
      }),
    ).toBe(1);
    expect(
      (await answers(id)).map((a) => [a.templateQuestionId, a.isNa, a.comment]).sort(),
    ).toEqual(
      [
        [q[0]!.id, false, 'รับผิดชอบดี'],
        [q[1]!.id, true, null],
      ].sort(),
    );

    await saveDraft(db, w.supervisorCtx, id, {
      version: 2,
      answers: [
        { templateQuestionId: q[0]!.id, optionId: null, comment: null },
        { templateQuestionId: q[2]!.id, optionId: q[2]!.options[2]!.id },
      ],
    });
    expect((await answers(id)).map((a) => a.templateQuestionId).sort()).toEqual(
      [q[1]!.id, q[2]!.id].sort(),
    );
    expect(await db.evaluationStatusHistory.count({ where: { evaluationId: id } })).toBe(2);
  });

  it('a returned evaluation resumes on save', async () => {
    const { w, id } = await setup();
    await db.evaluation.update({ where: { id }, data: { status: 'RETURNED' } });
    expect((await saveDraft(db, w.supervisorCtx, id, { version: 1, answers: [] })).status).toBe(
      'IN_PROGRESS',
    );
    expect(
      await db.evaluationStatusHistory.count({
        where: { evaluationId: id, fromStatus: 'RETURNED', toStatus: 'IN_PROGRESS' },
      }),
    ).toBe(1);
  });

  it('a stale version is a conflict and changes nothing (Review Focus 1)', async () => {
    const { w, id, q } = await setup();
    await saveDraft(db, w.supervisorCtx, id, {
      version: 1,
      answers: [{ templateQuestionId: q[0]!.id, optionId: q[0]!.options[0]!.id }],
    });
    await expect(
      saveDraft(db, w.supervisorCtx, id, {
        version: 1,
        answers: [{ templateQuestionId: q[0]!.id, optionId: q[0]!.options[4]!.id }],
      }),
    ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
    expect((await answers(id))[0]!.optionId).toBe(q[0]!.options[0]!.id);
  });

  describe('answers that do not match the template (Review Focus 3)', () => {
    it.each([
      ['a question of another template', 'templateQuestionId'],
      ['an option of another question', 'optionId'],
      ['a numeric value 1e3', 'numericValue'],
    ])('rejects %s', async (_, field) => {
      const { w, id, q } = await setup();
      const other = await makePublishedTemplate(db);
      const answer =
        field === 'templateQuestionId'
          ? { templateQuestionId: other.questions[0]!.id }
          : field === 'optionId'
            ? { templateQuestionId: q[0]!.id, optionId: q[1]!.options[0]!.id }
            : { templateQuestionId: q[0]!.id, numericValue: '1e3' };
      await expect(
        saveDraft(db, w.supervisorCtx, id, { version: 1, answers: [answer] }),
      ).rejects.toMatchObject({
        code: 'VALIDATION',
        details: { [`answers.0.${field}`]: expect.any(Array) },
      });
    });

    it('rejects over-long text, duplicate questions and ignores client scores', async () => {
      const { w, id, q } = await setup();
      await expect(
        saveDraft(db, w.supervisorCtx, id, {
          version: 1,
          answers: [{ templateQuestionId: q[0]!.id, textValue: 'ก'.repeat(4001) }],
        }),
      ).rejects.toMatchObject({ code: 'VALIDATION' });
      await expect(
        saveDraft(db, w.supervisorCtx, id, {
          version: 1,
          answers: [
            { templateQuestionId: q[0]!.id, optionId: q[0]!.options[0]!.id },
            { templateQuestionId: q[0]!.id, optionId: q[0]!.options[1]!.id },
          ],
        }),
      ).rejects.toMatchObject({
        code: 'VALIDATION',
        details: { 'answers.1.templateQuestionId': expect.any(Array) },
      });
      await saveDraft(db, w.supervisorCtx, id, {
        version: 1,
        answers: [
          { templateQuestionId: q[0]!.id, optionId: q[0]!.options[0]!.id, normalizedScore: '100' },
        ],
      });
      expect((await answers(id))[0]!.normalizedScore).toBeNull();
    });
  });

  it('refuses closed periods, submitted or cancelled evaluations and other users', async () => {
    const { w, id } = await setup();
    await expect(
      saveDraft(db, w.approverCtx, id, { version: 1, answers: [] }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(saveDraft(db, hr, id, { version: 1, answers: [] })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });

    const other = w.evaluationOf(w.staff[1]!.id);
    await db.evaluation.update({ where: { id: other }, data: { status: 'SUBMITTED' } });
    await expect(
      saveDraft(db, w.supervisorCtx, other, { version: 1, answers: [] }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });

    const assignment = await db.evaluationAssignment.findFirstOrThrow({
      where: { evaluation: { id } },
    });
    await closePeriod(db, hr, w.periodId, { version: (await getPeriod(db, w.periodId)).version });
    await expect(
      saveDraft(db, w.supervisorCtx, id, { version: 1, answers: [] }),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
      message: 'รอบการประเมินปิดแล้ว',
    });
    void assignment;
  });

  it('a cancelled assignment cannot be saved', async () => {
    const { w, id } = await setup();
    const a = await db.evaluationAssignment.findFirstOrThrow({ where: { evaluation: { id } } });
    await cancelAssignment(db, hr, a.id, { version: a.version, reason: 'ลาออก' });
    await expect(
      saveDraft(db, w.supervisorCtx, id, { version: 2, answers: [] }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('a numeric value too large for the column is VALIDATION, not 500 (final review I2)', async () => {
    const { w, id, q } = await setup();
    await expect(
      saveDraft(db, w.supervisorCtx, id, {
        version: 1,
        answers: [{ templateQuestionId: q[0]!.id, numericValue: '12345678901' }],
      }),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { 'answers.0.numericValue': expect.any(Array) },
    });
  });
});
