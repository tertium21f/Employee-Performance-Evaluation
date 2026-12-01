import type { Prisma } from '@/generated/prisma/client';
import type { DbClient } from '@/lib/prisma-client';
import { resolveTemplateRule } from '@/modules/periods/rules';
import { SUPER_PERMISSION } from '@/modules/rbac/policy';
import { getSetting } from '@/modules/settings/service';

export const EVALUATOR_PERMISSION = 'evaluation.edit';

/** Users whose roles grant `evaluation.edit` (or system.all). */
export async function hasEvaluatorPermission(db: DbClient | Tx, userId: string): Promise<boolean> {
  return (
    (await db.userRole.count({
      where: {
        userId,
        role: {
          permissions: {
            some: { permission: { code: { in: [EVALUATOR_PERMISSION, SUPER_PERMISSION] } } },
          },
        },
      },
    })) > 0
  );
}

type Tx = Prisma.TransactionClient;

import type { SkipReason } from './skip-reasons';

export { SKIP_REASON_TEXT, type SkipReason } from './skip-reasons';

export interface Candidate {
  employeeId: string;
  employeeCode: string;
  evaluatorUserId: string | null;
  templateVersionId: string | null;
  approverUserId: string | null;
  skip: SkipReason | null;
}

/** Who auto-assign would choose for each employee, without writing anything. */
export async function proposeAssignments(
  db: DbClient | Tx,
  periodId: string,
  employeeIds: string[],
): Promise<Candidate[]> {
  if (employeeIds.length === 0) return [];
  const rules = (
    await db.periodTemplateRule.findMany({
      where: { periodId },
      include: { templateVersion: { select: { status: true } } },
    })
  ).filter((r) => r.templateVersion.status === 'PUBLISHED');
  const employees = await db.employee.findMany({
    where: { id: { in: employeeIds } },
    select: {
      id: true,
      employeeCode: true,
      departmentId: true,
      positionId: true,
      department: { select: { defaultApproverUserId: true } },
      supervisors: {
        where: { isPrimary: true, effectiveTo: null },
        select: {
          supervisor: {
            select: { user: { select: { id: true, isActive: true, employeeId: true } } },
          },
        },
      },
    },
  });
  const allowSelfApproval = await getSetting(db as DbClient, 'workflow.allowSelfApproval');
  const out: Candidate[] = [];
  for (const e of employees) {
    const link = e.supervisors[0];
    const user = link?.supervisor.user;
    const rule = resolveTemplateRule(rules, e);
    const usable = !!user && user.isActive;
    const skip: SkipReason | null = !link
      ? 'NO_PRIMARY_SUPERVISOR'
      : !usable
        ? 'SUPERVISOR_HAS_NO_USER'
        : user.employeeId === e.id
          ? 'SELF_EVALUATION'
          : !(await hasEvaluatorPermission(db, user.id))
            ? 'SUPERVISOR_NOT_EVALUATOR'
            : !rule
              ? 'NO_TEMPLATE_RULE'
              : null;
    const approver = e.department.defaultApproverUserId;
    out.push({
      employeeId: e.id,
      employeeCode: e.employeeCode,
      evaluatorUserId: usable ? user.id : null,
      templateVersionId: rule?.templateVersionId ?? null,
      // the department approver cannot also approve their own evaluation: leave it empty for HR to fill (readiness flags it)
      approverUserId: usable && approver === user.id && !allowSelfApproval ? null : approver,
      skip,
    });
  }
  return out;
}
