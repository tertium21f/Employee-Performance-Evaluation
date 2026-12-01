import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closePeriod } from '@/modules/periods/lifecycle';
import { getPeriod } from '@/modules/periods/periods';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { runReport } from '@/modules/reports/run';
import { ctxFor, ensureRoles, makeActor, testDb } from '../helpers';
import { fillAndSubmit, makeOpenWorld } from '../evaluations/world';
import { addPeriodFor } from './world';

const db = testDb();
let hr: AuthContext;
const scopedTo = (...departmentIds: string[]) =>
  ctxFor(['report.view'], { userId: hr.userId, dataScope: 'DEPARTMENTS', departmentIds });

beforeAll(async () => {
  await ensureRoles(db);
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
});
afterAll(async () => {
  await db.$disconnect();
});

describe('evaluator-scores report', () => {
  it('compares each evaluator with the overall average', async () => {
    const w1 = await makeOpenWorld(db, hr, { subordinates: 1 });
    const w2 = await makeOpenWorld(db, hr, { subordinates: 1 });
    await fillAndSubmit(db, w1, w1.evaluationOf(w1.staff[0]!.id), 5);
    await fillAndSubmit(db, w2, w2.evaluationOf(w2.staff[0]!.id), 1);
    const r = await runReport(db, scopedTo(w1.dept.id, w2.dept.id), 'evaluator-scores', {
      year: '2026',
    });
    expect(r.rows).toHaveLength(2);
    const high = r.rows.find((x) => x.average === '100.00')!;
    const low = r.rows.find((x) => x.average !== '100.00')!;
    expect(Number(high.diff)).toBeGreaterThan(0);
    expect(Number(low.diff)).toBe(-Number(high.diff));
    expect(String(high.diff)).toMatch(/^\+?\d+\.\d{2}$/);
    expect(r.columns.map((c) => c.key)).toContain('grade:A+');
    expect(high['grade:A+']).toBe(1);
  });
});

describe('trend report', () => {
  it('one column per period, oldest first, with the latest change', async () => {
    const w = await makeOpenWorld(db, hr, { subordinates: 1 });
    const later = await addPeriodFor(db, hr, w);
    const emp = w.staff[0]!.id;
    await fillAndSubmit(db, w, w.evaluationOf(emp), 3);
    await fillAndSubmit(db, w, later.evaluationOf(emp), 5);
    const r = await runReport(db, scopedTo(w.dept.id), 'trend', { periodId: w.periodId });
    const periodCols = r.columns.filter((c) => c.key.startsWith('period:'));
    expect(periodCols.map((c) => c.key)).toEqual([
      `period:${w.periodId}`,
      `period:${later.periodId}`,
    ]);
    expect(periodCols.map((c) => c.header)).toEqual(['Annual 2026', 'Annual 2027']);
    const row = r.rows[0]!;
    expect(row[`period:${later.periodId}`]).toBe('100.00');
    const first = Number(row[`period:${w.periodId}`]);
    expect(Number(row.change)).toBeCloseTo(100 - first, 2);
  });
});

describe('sections report', () => {
  it('averages raw section scores per template version', async () => {
    const w = await makeOpenWorld(db, hr, { subordinates: 2 });
    await fillAndSubmit(db, w, w.evaluationOf(w.staff[0]!.id), 5);
    await fillAndSubmit(db, w, w.evaluationOf(w.staff[1]!.id), 1);
    const r = await runReport(db, hr, 'sections', { periodId: w.periodId });
    expect(r.rows.length).toBeGreaterThan(0);
    const first = r.rows[0]!;
    expect(first).toMatchObject({
      template: expect.stringMatching(/ v1$/),
      count: 2,
      max: '100.00',
    });
    expect(Number(first.average)).toBeLessThan(100);
    expect(first.weight).toEqual(expect.any(String));
  });
});

describe('outstanding report', () => {
  it('lists unapproved work with who holds it and days late', async () => {
    const w = await makeOpenWorld(db, hr, { subordinates: 2 });
    const [a, b] = w.staff.map((s) => w.evaluationOf(s.id));
    await db.evaluationAssignment.updateMany({
      where: { evaluation: { id: a } },
      data: { dueDate: new Date('2026-01-10') },
    });
    await fillAndSubmit(db, w, b!);
    const r = await runReport(db, hr, 'outstanding', { periodId: w.periodId });
    const byId = Object.fromEntries(r.rows.map((x) => [x.id, x]));
    expect(byId[a!]).toMatchObject({
      waitingFor: 'ผู้ประเมิน',
      holder: 'หัวหน้าคลัง',
      due: '2026-01-10',
    });
    expect(Number(byId[a!]!.daysOverdue)).toBeGreaterThan(0);
    expect(byId[b!]).toMatchObject({ waitingFor: 'ผู้อนุมัติ', holder: 'ผู้อนุมัติ', daysOverdue: 0 });
    expect(r.rows[0]!.id).toBe(a);

    await closePeriod(db, hr, w.periodId, { version: (await getPeriod(db, w.periodId)).version });
    const closed = await runReport(db, hr, 'outstanding', { periodId: w.periodId });
    expect(closed.rows.every((x) => x.daysOverdue === 0)).toBe(true);
  });
});
