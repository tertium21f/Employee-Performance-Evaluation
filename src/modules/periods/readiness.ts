import type { Prisma } from '@/generated/prisma/client';
import type { DbClient } from '@/lib/prisma-client';
import { proposeAssignments, SKIP_REASON_TEXT } from '@/modules/assignments/candidates';
import { hasApproverPermission, hasEvaluatorPermission } from '@/modules/assignments/candidates';
import { employeeScopeWhere } from '@/modules/organization/scope';
import type { AuthContext } from '@/modules/rbac/policy';
import { getSetting } from '@/modules/settings/service';

type Tx = Prisma.TransactionClient;

import type { ReadinessCode, ReadinessIssue } from './readiness-labels';

export type { ReadinessCode, ReadinessIssue } from './readiness-labels';
export { READINESS_GROUP_LABEL } from './readiness-labels';

/** Everything that must be fixed before a period can open (Design §11 step 3, D-48). */
export type ReadinessResult = Awaited<ReturnType<typeof fullReadiness>>;

/**
 * Readiness for a viewer: the Open decision always uses every participant (the period is master
 * data), but a scoped viewer only sees names in their scope; the rest is summarised (final review I7).
 */
export async function checkReadiness(db: DbClient | Tx, periodId: string, viewer?: AuthContext) {
  const full = await fullReadiness(db, periodId);
  return viewer ? redactReadiness(db, full, viewer) : full;
}

export async function redactReadiness(
  db: DbClient | Tx,
  r: ReadinessResult,
  viewer: AuthContext,
): Promise<ReadinessResult> {
  const ids = [...new Set(r.issues.map((i) => i.employeeId).filter((x): x is string => !!x))];
  if (ids.length === 0) return r;
  const visible = new Set(
    (
      await db.employee.findMany({
        where: { AND: [{ id: { in: ids } }, employeeScopeWhere(viewer)] },
        select: { id: true },
      })
    ).map((e) => e.id),
  );
  const hidden = r.issues.filter((i) => i.employeeId && !visible.has(i.employeeId));
  if (hidden.length === 0) return r;
  return {
    ...r,
    issues: [
      ...r.issues.filter((i) => !i.employeeId || visible.has(i.employeeId)),
      {
        code: 'OUT_OF_SCOPE',
        message: `มีปัญหาอีก ${hidden.length} รายการของพนักงานนอกขอบเขตข้อมูลของคุณ`,
      },
    ],
  };
}

async function fullReadiness(db: DbClient | Tx, periodId: string) {
  const issues: ReadinessIssue[] = [];
  const scale = await db.gradingScaleVersion.count({ where: { scale: { code: 'DEFAULT' } } });
  if (scale === 0)
    issues.push({ code: 'NO_GRADING_SCALE', message: 'ยังไม่มีเกณฑ์เกรด กรุณาตั้งค่าเกณฑ์เกรดก่อน' });
  const participants = await db.periodParticipant.findMany({
    where: { periodId },
    orderBy: { employee: { employeeCode: 'asc' } },
    include: {
      employee: {
        select: {
          id: true,
          employeeCode: true,
          firstName: true,
          lastName: true,
          status: true,
          assignments: {
            where: { periodId, isCancelled: false },
            include: {
              evaluator: { select: { id: true, isActive: true, employeeId: true } },
              approver: { select: { id: true, isActive: true, employeeId: true } },
              templateVersion: { select: { status: true } },
            },
          },
        },
      },
    },
  });
  if (participants.length === 0) {
    issues.push({ code: 'NO_PARTICIPANTS', message: 'ยังไม่ได้เลือกพนักงานที่เข้าร่วมรอบนี้' });
  }
  const allowSelfApproval = await getSetting(db as DbClient, 'workflow.allowSelfApproval');
  const unassigned = participants
    .filter((p) => p.employee.assignments.length === 0)
    .map((p) => p.employeeId);
  const proposals = new Map(
    (await proposeAssignments(db, periodId, unassigned)).map((c) => [c.employeeId, c]),
  );
  let assigned = 0;

  for (const { employee: e } of participants) {
    const who = {
      employeeId: e.id,
      employeeCode: e.employeeCode,
      employeeName: `${e.firstName} ${e.lastName}`,
    };
    const add = (code: ReadinessCode, message: string) => issues.push({ code, ...who, message });
    if (e.status !== 'ACTIVE')
      add('EMPLOYEE_NOT_ACTIVE', 'พนักงานไม่ได้มีสถานะ ACTIVE — นำออกจากรอบหรือแก้สถานะ');
    const a = e.assignments[0];
    if (!a) {
      const c = proposals.get(e.id);
      add(
        'NOT_ASSIGNED',
        c?.skip
          ? `ยังไม่มีผู้ประเมิน: ${SKIP_REASON_TEXT[c.skip]}`
          : 'ยังไม่ได้มอบหมาย — กด Auto Assign หรือมอบหมายเอง',
      );
      continue;
    }
    assigned++;
    if (!a.evaluator.isActive) add('EVALUATOR_INACTIVE', 'บัญชีผู้ประเมินถูกปิดใช้งาน — เปลี่ยนผู้ประเมิน');
    else if (!(await hasEvaluatorPermission(db, a.evaluator.id)))
      add('EVALUATOR_NO_PERMISSION', 'ผู้ประเมินไม่มีสิทธิ์ประเมิน — เปลี่ยนผู้ประเมินหรือแก้ Role');
    if (a.evaluator.employeeId === e.id) add('SELF_EVALUATION', 'ผู้ประเมินเป็นพนักงานคนเดียวกัน');
    if (!a.approver) add('NO_APPROVER', 'ยังไม่มีผู้อนุมัติ — กำหนดผู้อนุมัติหรือผู้อนุมัติประจำแผนก');
    else if (!a.approver.isActive) add('NO_APPROVER', 'บัญชีผู้อนุมัติถูกปิดใช้งาน — เปลี่ยนผู้อนุมัติ');
    else if (a.approver.employeeId === e.id)
      add('SELF_APPROVAL', 'ผู้อนุมัติเป็นพนักงานคนเดียวกัน — เปลี่ยนผู้อนุมัติ');
    else if (a.approver.id === a.evaluator.id && !allowSelfApproval)
      add('SELF_APPROVAL', 'ผู้ประเมินและผู้อนุมัติเป็นคนเดียวกัน');
    else if (!(await hasApproverPermission(db, a.approver.id)))
      add('NO_APPROVER', 'ผู้อนุมัติไม่มีสิทธิ์อนุมัติ — เปลี่ยนผู้อนุมัติหรือแก้ Role');
    if (a.templateVersion.status !== 'PUBLISHED')
      add(
        'TEMPLATE_NOT_PUBLISHED',
        'Template ที่มอบหมายไม่ได้อยู่ในสถานะเผยแพร่ (ถูก Archive) — เปลี่ยน Template',
      );
  }
  return {
    ready: issues.length === 0,
    issues,
    summary: { participants: participants.length, assigned },
  };
}
