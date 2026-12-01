import type { Prisma } from '@/generated/prisma/client';
import type { DbClient } from '@/lib/prisma-client';
import { resolveTemplateRule } from '@/modules/periods/rules';

type Tx = Prisma.TransactionClient;

export type SkipReason =
  | 'NO_PRIMARY_SUPERVISOR'
  | 'SUPERVISOR_HAS_NO_USER'
  | 'NO_TEMPLATE_RULE'
  | 'SELF_EVALUATION'
  | 'NOT_ALLOWED';

export const SKIP_REASON_TEXT: Record<SkipReason, string> = {
  NO_PRIMARY_SUPERVISOR: 'ไม่มีหัวหน้าหลัก',
  SUPERVISOR_HAS_NO_USER: 'หัวหน้าหลักยังไม่มีบัญชีผู้ใช้ที่ใช้งานได้',
  NO_TEMPLATE_RULE: 'ไม่มี Template ที่ตรงกับแผนก/ตำแหน่ง',
  SELF_EVALUATION: 'หัวหน้าหลักเป็นบัญชีของพนักงานคนนี้เอง',
  NOT_ALLOWED: 'มอบหมายไม่ได้',
};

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
  return employees.map((e) => {
    const link = e.supervisors[0];
    const user = link?.supervisor.user;
    const rule = resolveTemplateRule(rules, e);
    const skip: SkipReason | null = !link
      ? 'NO_PRIMARY_SUPERVISOR'
      : !user || !user.isActive
        ? 'SUPERVISOR_HAS_NO_USER'
        : user.employeeId === e.id
          ? 'SELF_EVALUATION'
          : !rule
            ? 'NO_TEMPLATE_RULE'
            : null;
    return {
      employeeId: e.id,
      employeeCode: e.employeeCode,
      evaluatorUserId: user?.isActive ? user.id : null,
      templateVersionId: rule?.templateVersionId ?? null,
      approverUserId: e.department.defaultApproverUserId,
      skip,
    };
  });
}
