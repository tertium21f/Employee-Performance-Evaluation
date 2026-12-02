import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { getDashboard } from '@/modules/reports/dashboard';
import { loadFilterOptions } from '@/modules/reports/facts';
import { runReport } from '@/modules/reports/run';
import { ensureRoles, makeActor, testDb } from '../helpers';
import { fillAndSubmit, makeOpenWorld } from '../evaluations/world';

const db = testDb();
let hr: AuthContext;

beforeAll(async () => {
  await ensureRoles(db);
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
});
afterAll(async () => {
  await db.$disconnect();
});

describe('M10 final review fixes', () => {
  it('I1: a stale sort column is ignored for pages but the filters still apply', async () => {
    const w = await makeOpenWorld(db, hr, { subordinates: 2 });
    const r = await runReport(
      db,
      hr,
      'employee',
      { periodId: w.periodId, sort: 'period:gone' },
      { lenientSort: true },
    );
    expect(r.total).toBe(2); // still filtered to this period
    expect(r.sort).toBe('employeeCode'); // default order
    await expect(
      runReport(db, hr, 'employee', { periodId: w.periodId, sort: 'period:gone' }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('I2: results carry the configured precision', async () => {
    const w = await makeOpenWorld(db, hr);
    await fillAndSubmit(db, w, w.evaluationOf(w.staff[0]!.id));
    await db.systemSetting.upsert({
      where: { key: 'scoring.decimalPrecision' },
      create: { key: 'scoring.decimalPrecision', value: 3 },
      update: { value: 3 },
    });
    try {
      const r = await runReport(db, hr, 'department', { periodId: w.periodId });
      expect(r.precision).toBe(3);
      expect(r.rows[0]!.average).toBe('100.000');
      expect((await getDashboard(db, hr, { periodId: w.periodId })).precision).toBe(3);
    } finally {
      await db.systemSetting.update({
        where: { key: 'scoring.decimalPrecision' },
        data: { value: 2 },
      });
    }
  });

  it('I3: filter options and the dashboard never load section scores', async () => {
    const w = await makeOpenWorld(db, hr);
    await fillAndSubmit(db, w, w.evaluationOf(w.staff[0]!.id));
    const spy = vi.spyOn(db.evaluation, 'findMany');
    try {
      await loadFilterOptions(db, w.supervisorCtx);
      await getDashboard(db, w.supervisorCtx, {});
      for (const [args] of spy.mock.calls) {
        expect(JSON.stringify(args)).not.toContain('sectionScores');
      }
      const sections = await runReport(db, w.supervisorCtx, 'sections', { periodId: w.periodId });
      expect(sections.rows.length).toBeGreaterThan(0);
    } finally {
      spy.mockRestore();
    }
  });
});
