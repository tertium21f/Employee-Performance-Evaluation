import type { DbClient } from '@/lib/prisma-client';
import { autoAssign } from '@/modules/assignments/service';
import { openPeriod } from '@/modules/periods/lifecycle';
import { createPeriod, getPeriod } from '@/modules/periods/periods';
import { addParticipants, replaceRules } from '@/modules/periods/setup';
import type { AuthContext } from '@/modules/rbac/policy';
import { uniqueCode } from '../helpers';
import type { makeOpenWorld } from '../evaluations/world';

/** A second, later (2027) OPEN period for the same staff and supervisor; returns its id and evaluation ids. */
export async function addPeriodFor(
  db: DbClient,
  hr: AuthContext,
  w: Awaited<ReturnType<typeof makeOpenWorld>>,
) {
  const { id: periodId } = await createPeriod(db, hr, {
    code: uniqueCode('PX'),
    name: 'Annual 2027',
    year: 2027,
    performanceStart: '2027-01-01',
    performanceEnd: '2027-12-31',
    openDate: '2026-12-01',
    dueDate: '2099-12-15',
    approvalDueDate: '2099-12-31',
  });
  await replaceRules(db, hr, periodId, {
    version: 1,
    rules: [{ templateVersionId: w.tpl.version.id }],
  });
  await addParticipants(db, hr, periodId, { employeeIds: w.staff.map((e) => e.id) });
  await autoAssign(db, hr, periodId, {});
  await openPeriod(db, hr, periodId, { version: (await getPeriod(db, periodId)).version });
  const evaluations = await db.evaluation.findMany({
    where: { assignment: { periodId } },
    include: { assignment: true },
  });
  const byEmployee = new Map(evaluations.map((e) => [e.assignment.employeeId, e.id]));
  return { periodId, evaluationOf: (employeeId: string) => byEmployee.get(employeeId)! };
}
