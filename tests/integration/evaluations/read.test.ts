import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cancelAssignment, updateAssignment } from '@/modules/assignments/service';
import {
  getEvaluationForm,
  listMyEvaluations,
  listMyEvaluationsQuery,
  readEvaluationPhoto,
} from '@/modules/evaluations/read';
import { closePeriod } from '@/modules/periods/lifecycle';
import { getPeriod } from '@/modules/periods/periods';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { ctxFor, ensureRoles, makeActor, testDb } from '../helpers';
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

const answerAll = async (evaluationId: string, count?: number) => {
  const e = await db.evaluation.findUniqueOrThrow({
    where: { id: evaluationId },
    include: { assignment: true },
  });
  const qs = await db.templateQuestion.findMany({
    where: { section: { templateVersionId: e.assignment.templateVersionId } },
    include: { options: { orderBy: { sortOrder: 'desc' } } },
  });
  for (const q of qs.slice(0, count ?? qs.length)) {
    await db.evaluationAnswer.create({
      data: { evaluationId, templateQuestionId: q.id, optionId: q.options[0]!.id },
    });
  }
  return qs.length;
};

describe('listMyEvaluations', () => {
  it('lists only my active assignments in opened periods with progress and the next action', async () => {
    const w = await makeOpenWorld(db, hr, { subordinates: 3 });
    const [a, b, c] = w.staff.map((s) => w.evaluationOf(s.id));
    const total = await answerAll(a!, 1);
    await db.evaluation.update({ where: { id: a! }, data: { status: 'IN_PROGRESS' } });
    await db.evaluation.update({ where: { id: b! }, data: { status: 'SUBMITTED' } });
    const cAssignment = await db.evaluationAssignment.findFirstOrThrow({
      where: { evaluation: { id: c! } },
    });
    await cancelAssignment(db, hr, cAssignment.id, {
      version: cAssignment.version,
      reason: 'ลาออก',
    });

    const { items, total: count } = await listMyEvaluations(db, w.supervisorCtx, {});
    expect(count).toBe(2);
    const byId = Object.fromEntries(items.map((i) => [i.id, i]));
    expect(byId[a!]).toMatchObject({
      status: 'IN_PROGRESS',
      answered: 1,
      total,
      action: 'CONTINUE',
      departmentName: 'Warehouse',
    });
    expect(byId[b!]).toMatchObject({ status: 'SUBMITTED', action: 'VIEW' });
    expect(items[0]!.id).toBe(a); // not yet submitted first

    expect(
      (
        await listMyEvaluations(
          db,
          w.supervisorCtx,
          listMyEvaluationsQuery.parse({ status: 'SUBMITTED' }),
        )
      ).items.map((i) => i.id),
    ).toEqual([b]);
    expect(
      (
        await listMyEvaluations(db, w.supervisorCtx, { search: w.staff[0]!.employeeCode })
      ).items.map((i) => i.id),
    ).toEqual([a]);
  });

  it('offers only "view" once the period is closed', async () => {
    const w = await makeOpenWorld(db, hr);
    await closePeriod(db, hr, w.periodId, { version: (await getPeriod(db, w.periodId)).version });
    const { items } = await listMyEvaluations(db, w.supervisorCtx, {});
    expect(items.map((i) => i.action)).toEqual(['VIEW', 'VIEW']);
    expect(items.every((i) => !i.overdue)).toBe(true);
  });

  it('hides evaluations of periods that are still DRAFT', async () => {
    const w = await makeOpenWorld(db, hr, { open: false });
    expect((await listMyEvaluations(db, w.supervisorCtx, {})).total).toBe(0);
  });
});

describe('getEvaluationForm', () => {
  it('another supervisor gets 404; the approver and HR read-only; a replaced evaluator 404 (Review Focus 5)', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = w.evaluationOf(w.staff[0]!.id);
    const stranger = ctxFor(['evaluation.view', 'evaluation.edit'], {
      userId: (await w.user('คนอื่น', 'SUPERVISOR')).id,
      dataScope: 'ASSIGNED',
    });
    await expect(getEvaluationForm(db, stranger, id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await getEvaluationForm(db, w.approverCtx, id)).toMatchObject({ editable: false });
    expect(await getEvaluationForm(db, hr, id)).toMatchObject({ editable: false });

    const mine = await getEvaluationForm(db, w.supervisorCtx, id);
    expect(mine).toMatchObject({
      editable: true,
      readOnlyReason: null,
      status: 'PENDING',
      evaluatorName: 'หัวหน้าคลัง',
    });
    expect(mine.template.sections.map((s) => s.title)).toEqual(['Common', 'Functional']);
    expect(mine.requiredSummary).toEqual({
      strengths: true,
      improvements: true,
      developmentPlan: true,
    });

    const other = await w.user('หัวหน้าใหม่', 'SUPERVISOR');
    const assignment = await db.evaluationAssignment.findFirstOrThrow({
      where: { evaluation: { id } },
    });
    await updateAssignment(db, hr, assignment.id, {
      version: assignment.version,
      evaluatorUserId: other.id,
      reason: 'ย้าย',
    });
    await expect(getEvaluationForm(db, w.supervisorCtx, id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('is read-only with a reason when the period is closed or the evaluation was submitted', async () => {
    const w = await makeOpenWorld(db, hr);
    const [a, b] = w.staff.map((s) => w.evaluationOf(s.id));
    await db.evaluation.update({ where: { id: b! }, data: { status: 'SUBMITTED' } });
    expect(await getEvaluationForm(db, w.supervisorCtx, b!)).toMatchObject({
      editable: false,
      readOnlyReason: 'ส่งแบบประเมินแล้ว',
    });
    await closePeriod(db, hr, w.periodId, { version: (await getPeriod(db, w.periodId)).version });
    expect(await getEvaluationForm(db, w.supervisorCtx, a!)).toMatchObject({
      editable: false,
      readOnlyReason: 'รอบการประเมินปิดแล้ว',
    });
  });

  it('hides scores from the evaluator when the period hides them, not from HR (Review Focus 5)', async () => {
    const w = await makeOpenWorld(db, hr);
    await db.evaluationPeriod.update({
      where: { id: w.periodId },
      data: { scoreVisibleToEvaluator: false },
    });
    const id = w.evaluationOf(w.staff[0]!.id);
    await db.evaluation.update({
      where: { id },
      data: { status: 'SUBMITTED', finalScore: 88, gradeCode: 'B', gradeLabel: 'B' },
    });
    expect(await getEvaluationForm(db, w.supervisorCtx, id)).toMatchObject({
      scoreVisible: false,
      scores: null,
    });
    expect((await getEvaluationForm(db, hr, id)).scores).toMatchObject({
      final: '88',
      gradeCode: 'B',
    });
  });
});

describe('readEvaluationPhoto', () => {
  it('404 outside scope and when there is no photo', async () => {
    const w = await makeOpenWorld(db, hr);
    const id = w.evaluationOf(w.staff[0]!.id);
    const stranger = ctxFor(['evaluation.view'], {
      userId: (await w.user('คนอื่น', 'SUPERVISOR')).id,
      dataScope: 'ASSIGNED',
    });
    await expect(readEvaluationPhoto(db, stranger, id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(readEvaluationPhoto(db, w.supervisorCtx, id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});
