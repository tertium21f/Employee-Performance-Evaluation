import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { fromDateOnly } from '@/lib/dates';
import { AppError, assertUuid, isPrismaError, parseInput } from '@/lib/errors';
import { optionalText, paginationSchema } from '@/lib/list-query';
import type { DbClient } from '@/lib/prisma-client';
import { writeAudit } from '@/modules/audit/service';
import { TRANSITIONS } from '@/modules/evaluations/workflow';
import { employeeScopeWhere } from '@/modules/organization/scope';
import { assertPeriodEditable, getPeriod, lockPeriod } from '@/modules/periods/periods';
import { resolveTemplateRule } from '@/modules/periods/rules';
import { addParticipantsTx } from '@/modules/periods/setup';
import type { AuthContext } from '@/modules/rbac/policy';
import { SUPER_PERMISSION } from '@/modules/rbac/policy';
import { getSetting } from '@/modules/settings/service';
import {
  EVALUATOR_PERMISSION,
  hasApproverPermission,
  hasEvaluatorPermission,
  proposeAssignments,
  type SkipReason,
} from './candidates';

type Tx = Prisma.TransactionClient;
type EvaluationStatusValue =
  'PENDING' | 'IN_PROGRESS' | 'SUBMITTED' | 'UNDER_REVIEW' | 'RETURNED' | 'APPROVED' | 'CANCELLED';

export { EVALUATOR_PERMISSION, hasApproverPermission, hasEvaluatorPermission } from './candidates';

export { lockPeriod } from '@/modules/periods/periods';

export interface AssignmentDraft {
  periodId: string;
  employeeId: string;
  evaluatorUserId: string;
  templateVersionId: string;
  approverUserId: string | null;
  dueDate: Date;
}

const invalid = (field: string, message: string): never => {
  throw new AppError('VALIDATION', message, { [field]: [message] });
};

async function checkEvaluator(tx: Tx, evaluatorUserId: string, employeeId: string) {
  const u = await tx.user.findUnique({
    where: { id: evaluatorUserId },
    select: { isActive: true, employeeId: true },
  });
  if (!u || !u.isActive) invalid('evaluatorUserId', 'ไม่พบผู้ประเมิน หรือบัญชีถูกปิดใช้งาน');
  if (u!.employeeId === employeeId) invalid('evaluatorUserId', 'ผู้ประเมินต้องไม่ใช่พนักงานคนเดียวกัน');
  if (!(await hasEvaluatorPermission(tx, evaluatorUserId)))
    invalid('evaluatorUserId', 'ผู้ใช้นี้ไม่มีสิทธิ์ประเมิน');
}

async function checkApprover(
  tx: Tx,
  approverUserId: string | null,
  evaluatorUserId: string,
  employeeId: string,
) {
  if (!approverUserId) return;
  const u = await tx.user.findUnique({
    where: { id: approverUserId },
    select: { isActive: true, employeeId: true },
  });
  if (!u || !u.isActive) invalid('approverUserId', 'ไม่พบผู้อนุมัติ หรือบัญชีถูกปิดใช้งาน');
  if (u!.employeeId === employeeId) invalid('approverUserId', 'ผู้อนุมัติต้องไม่ใช่พนักงานคนเดียวกัน');
  if (!(await hasApproverPermission(tx, approverUserId)))
    invalid('approverUserId', 'ผู้ใช้นี้ไม่มีสิทธิ์อนุมัติ');
  if (
    approverUserId === evaluatorUserId &&
    !(await getSetting(tx as unknown as DbClient, 'workflow.allowSelfApproval'))
  ) {
    invalid('approverUserId', 'ผู้อนุมัติต้องไม่ใช่ผู้ประเมินคนเดียวกัน');
  }
}

async function checkTemplate(tx: Tx, templateVersionId: string) {
  const v = await tx.templateVersion.findUnique({
    where: { id: templateVersionId },
    select: { status: true },
  });
  if (v?.status !== 'PUBLISHED') invalid('templateVersionId', 'ต้องเลือกแบบประเมินเวอร์ชันที่เผยแพร่แล้ว');
}

/** Every rule an assignment must satisfy (shared by auto, manual and bulk). Reads only. */
async function checkDraft(tx: Tx, actor: AuthContext, d: AssignmentDraft) {
  const e = await tx.employee.findFirst({
    where: { AND: [{ id: d.employeeId }, employeeScopeWhere(actor)] },
    select: { status: true },
  });
  if (!e) throw new AppError('NOT_FOUND');
  if (e.status !== 'ACTIVE') invalid('employeeId', 'มอบหมายได้เฉพาะพนักงานที่มีสถานะ ACTIVE');
  await checkEvaluator(tx, d.evaluatorUserId, d.employeeId);
  await checkApprover(tx, d.approverUserId, d.evaluatorUserId, d.employeeId);
  await checkTemplate(tx, d.templateVersionId);
  if (
    await tx.evaluationAssignment.count({
      where: { periodId: d.periodId, employeeId: d.employeeId, isCancelled: false },
    })
  ) {
    throw new AppError('CONFLICT', 'พนักงานคนนี้มีผู้ประเมินในรอบนี้แล้ว');
  }
}

async function snapshotNames(
  tx: Tx,
  d: Pick<AssignmentDraft, 'evaluatorUserId' | 'approverUserId' | 'templateVersionId'>,
) {
  const evaluator = await tx.user.findUniqueOrThrow({
    where: { id: d.evaluatorUserId },
    select: { displayName: true },
  });
  const approver = d.approverUserId
    ? await tx.user.findUniqueOrThrow({
        where: { id: d.approverUserId },
        select: { displayName: true },
      })
    : null;
  const tv = await tx.templateVersion.findUniqueOrThrow({
    where: { id: d.templateVersionId },
    select: { versionNo: true, name: true },
  });
  return {
    evaluatorName: evaluator.displayName,
    approverName: approver?.displayName ?? null,
    templateName: tv.name,
    templateVersionNo: tv.versionNo,
  };
}

async function insertAssignment(
  tx: Tx,
  actor: AuthContext,
  d: AssignmentDraft,
  source: 'AUTO' | 'MANUAL' | 'BULK',
) {
  await addParticipantsTx(tx, actor, d.periodId, [d.employeeId]);
  const e = await tx.employee.findUniqueOrThrow({
    where: { id: d.employeeId },
    include: { department: { select: { name: true } }, position: { select: { name: true } } },
  });
  const a = await tx.evaluationAssignment.create({
    data: { ...d, createdById: actor.userId, updatedById: actor.userId },
    select: { id: true },
  });
  const ev = await tx.evaluation.create({
    data: {
      assignmentId: a.id,
      employeeCode: e.employeeCode,
      employeeName: `${e.firstName} ${e.lastName}`,
      departmentId: e.departmentId,
      departmentName: e.department.name,
      positionId: e.positionId,
      positionName: e.position.name,
      ...(await snapshotNames(tx, d)),
    },
    select: { id: true },
  });
  await tx.evaluationStatusHistory.create({
    data: { evaluationId: ev.id, fromStatus: null, toStatus: 'PENDING', actorUserId: actor.userId },
  });
  await writeAudit(tx, {
    userId: actor.userId,
    action: 'ASSIGNMENT_CREATE',
    module: 'assignment',
    recordId: a.id,
    newValue: { source, ...d, dueDate: fromDateOnly(d.dueDate), evaluationId: ev.id },
  });
  return { id: a.id, evaluationId: ev.id };
}

export async function createAssignmentTx(
  tx: Tx,
  actor: AuthContext,
  d: AssignmentDraft,
  source: 'AUTO' | 'MANUAL' | 'BULK',
) {
  await checkDraft(tx, actor, d);
  return insertAssignment(tx, actor, d, source);
}

const DUPLICATE = 'พนักงานคนนี้มีผู้ประเมินในรอบนี้แล้ว';
const mapDuplicate = (e: unknown) => {
  if (isPrismaError(e, 'P2002')) throw new AppError('CONFLICT', DUPLICATE);
  throw e;
};

async function openPeriodFor(tx: Tx, periodId: string) {
  const period = await getPeriod(tx, periodId);
  assertPeriodEditable(period);
  return period;
}

/** Template from the period rules and the department's default approver (D-03). */
async function defaultsFor(tx: Tx, periodId: string, employeeId: string) {
  const e = await tx.employee.findUnique({
    where: { id: employeeId },
    select: {
      departmentId: true,
      positionId: true,
      department: { select: { defaultApproverUserId: true } },
    },
  });
  if (!e) throw new AppError('NOT_FOUND');
  const rules = (
    await tx.periodTemplateRule.findMany({
      where: { periodId },
      include: { templateVersion: { select: { status: true } } },
    })
  ).filter((r) => r.templateVersion.status === 'PUBLISHED');
  return {
    templateVersionId: resolveTemplateRule(rules, e)?.templateVersionId ?? null,
    approverUserId: e.department.defaultApproverUserId,
  };
}

const autoInput = z.object({ employeeIds: z.array(z.uuid()).max(2000).optional() });

export async function autoAssign(db: DbClient, actor: AuthContext, periodId: string, raw: unknown) {
  const input = parseInput(autoInput, raw);
  return db.$transaction(
    async (tx) => {
      await lockPeriod(tx, periodId);
      const period = await openPeriodFor(tx, periodId);
      const scope = employeeScopeWhere(actor);
      const pending = await tx.periodParticipant.findMany({
        where: {
          periodId,
          ...(input.employeeIds ? { employeeId: { in: input.employeeIds } } : {}),
          employee: { AND: [scope, { assignments: { none: { periodId, isCancelled: false } } }] },
        },
        select: { employeeId: true },
      });
      const candidates = await proposeAssignments(
        tx,
        periodId,
        pending.map((p) => p.employeeId),
      );
      const skipped: {
        employeeId: string;
        employeeCode: string;
        reason: SkipReason;
        message?: string;
      }[] = [];
      let created = 0;
      for (const c of candidates) {
        if (c.skip) {
          skipped.push({ employeeId: c.employeeId, employeeCode: c.employeeCode, reason: c.skip });
          continue;
        }
        const d: AssignmentDraft = {
          periodId,
          employeeId: c.employeeId,
          evaluatorUserId: c.evaluatorUserId!,
          templateVersionId: c.templateVersionId!,
          approverUserId: c.approverUserId,
          dueDate: new Date(`${period.dueDate}T00:00:00Z`),
        };
        try {
          await checkDraft(tx, actor, d);
        } catch (e) {
          if (!(e instanceof AppError)) throw e;
          skipped.push({
            employeeId: c.employeeId,
            employeeCode: c.employeeCode,
            reason: 'NOT_ALLOWED',
            message: e.message,
          });
          continue;
        }
        await insertAssignment(tx, actor, d, 'AUTO');
        created++;
      }
      return { created, skipped };
    },
    { timeout: 60_000 },
  );
}

const manualInput = z.object({
  periodId: z.uuid(),
  employeeId: z.uuid(),
  evaluatorUserId: z.uuid(),
  templateVersionId: z.uuid().optional(),
  approverUserId: z.uuid().nullish(),
});

export async function assignManual(db: DbClient, actor: AuthContext, raw: unknown) {
  const input = parseInput(manualInput, raw);
  return db
    .$transaction(async (tx) => {
      await lockPeriod(tx, input.periodId);
      const period = await openPeriodFor(tx, input.periodId);
      const defaults = await defaultsFor(tx, input.periodId, input.employeeId);
      const templateVersionId =
        input.templateVersionId ??
        defaults.templateVersionId ??
        invalid('templateVersionId', 'ไม่มี Template ที่ตรงกับพนักงานคนนี้ กรุณาเลือก Template');
      const { id } = await createAssignmentTx(
        tx,
        actor,
        {
          periodId: input.periodId,
          employeeId: input.employeeId,
          evaluatorUserId: input.evaluatorUserId,
          templateVersionId,
          approverUserId:
            input.approverUserId === undefined ? defaults.approverUserId : input.approverUserId,
          dueDate: new Date(`${period.dueDate}T00:00:00Z`),
        },
        'MANUAL',
      );
      return { id };
    })
    .catch(mapDuplicate);
}

const bulkInput = z.object({
  periodId: z.uuid(),
  employeeIds: z.array(z.uuid()).min(1).max(500),
  evaluatorUserId: z.uuid(),
  templateVersionId: z.uuid().optional(),
  approverUserId: z.uuid().nullish(),
});

export async function assignBulk(db: DbClient, actor: AuthContext, raw: unknown) {
  const input = parseInput(bulkInput, raw);
  return db
    .$transaction(
      async (tx) => {
        await lockPeriod(tx, input.periodId);
        const period = await openPeriodFor(tx, input.periodId);
        const drafts: AssignmentDraft[] = [];
        const errors: Record<string, string[]> = {};
        for (const employeeId of [...new Set(input.employeeIds)]) {
          const e = await tx.employee.findFirst({
            where: { AND: [{ id: employeeId }, employeeScopeWhere(actor)] },
            select: { employeeCode: true },
          });
          if (!e) throw new AppError('NOT_FOUND');
          const defaults = await defaultsFor(tx, input.periodId, employeeId);
          const templateVersionId = input.templateVersionId ?? defaults.templateVersionId;
          if (!templateVersionId) {
            errors[`employees.${e.employeeCode}`] = ['ไม่มี Template ที่ตรงกับพนักงานคนนี้'];
            continue;
          }
          const d: AssignmentDraft = {
            periodId: input.periodId,
            employeeId,
            evaluatorUserId: input.evaluatorUserId,
            templateVersionId,
            approverUserId:
              input.approverUserId === undefined ? defaults.approverUserId : input.approverUserId,
            dueDate: new Date(`${period.dueDate}T00:00:00Z`),
          };
          try {
            await checkDraft(tx, actor, d);
            drafts.push(d);
          } catch (err) {
            if (!(err instanceof AppError)) throw err;
            errors[`employees.${e.employeeCode}`] = [err.message];
          }
        }
        if (Object.keys(errors).length > 0) {
          throw new AppError(
            'VALIDATION',
            `มอบหมายไม่ได้ ${Object.keys(errors).length} คน — ไม่มีการเปลี่ยนแปลง`,
            errors,
          );
        }
        for (const d of drafts) await insertAssignment(tx, actor, d, 'BULK');
        return { created: drafts.length };
      },
      { timeout: 60_000 },
    )
    .catch(mapDuplicate);
}

async function loadAssignment(tx: Tx, id: string) {
  assertUuid(id);
  const a = await tx.evaluationAssignment.findUnique({
    where: { id },
    include: { evaluation: true },
  });
  if (!a) throw new AppError('NOT_FOUND');
  return a;
}

const reasonText = z
  .string()
  .trim()
  .max(1000)
  .optional()
  .transform((v) => v || undefined);

const updateInput = z.object({
  version: z.number().int().min(1),
  evaluatorUserId: z.uuid().optional(),
  approverUserId: z.uuid().nullable().optional(),
  templateVersionId: z.uuid().optional(),
  reason: reasonText,
});

const EVALUATOR_CHANGEABLE: EvaluationStatusValue[] = ['PENDING', 'IN_PROGRESS', 'RETURNED'];
/**
 * The approver may change until the result is approved. During review (M9 final review I1) the change
 * needs a reason and sends the document back to SUBMITTED, so the new approver starts the review.
 */
const APPROVER_CHANGEABLE: EvaluationStatusValue[] = [
  'PENDING',
  'IN_PROGRESS',
  'RETURNED',
  'SUBMITTED',
  'UNDER_REVIEW',
];

export async function updateAssignment(db: DbClient, actor: AuthContext, id: string, raw: unknown) {
  const input = parseInput(updateInput, raw);
  await db.$transaction(async (tx) => {
    const a = await loadAssignment(tx, id);
    await lockPeriod(tx, a.periodId);
    await openPeriodFor(tx, a.periodId);
    await assertAssignmentInScope(tx, actor, a.employeeId);
    if (a.isCancelled) throw new AppError('CONFLICT', 'การมอบหมายนี้ถูกยกเลิกแล้ว');
    const status = (a.evaluation?.status ?? 'PENDING') as EvaluationStatusValue;
    const evaluatorChanged = !!input.evaluatorUserId && input.evaluatorUserId !== a.evaluatorUserId;
    const templateChanged =
      !!input.templateVersionId && input.templateVersionId !== a.templateVersionId;
    const next = {
      evaluatorUserId: input.evaluatorUserId ?? a.evaluatorUserId,
      approverUserId: input.approverUserId === undefined ? a.approverUserId : input.approverUserId,
      templateVersionId: input.templateVersionId ?? a.templateVersionId,
    };
    if (evaluatorChanged) {
      if (!input.reason) invalid('reason', 'กรุณาระบุเหตุผลที่เปลี่ยนผู้ประเมิน');
      if (!EVALUATOR_CHANGEABLE.includes(status))
        throw new AppError('CONFLICT', 'เปลี่ยนผู้ประเมินได้เฉพาะก่อนส่งแบบประเมิน');
      await checkEvaluator(tx, next.evaluatorUserId, a.employeeId);
    }
    if (templateChanged) {
      if (status !== 'PENDING')
        throw new AppError('CONFLICT', 'เปลี่ยน Template ได้เฉพาะก่อนเริ่มประเมิน');
      await checkTemplate(tx, next.templateVersionId);
    }
    if (next.approverUserId !== a.approverUserId) {
      if (!APPROVER_CHANGEABLE.includes(status))
        throw new AppError('CONFLICT', 'เปลี่ยนผู้อนุมัติได้เฉพาะก่อนอนุมัติ');
      if (status === 'UNDER_REVIEW' && !input.reason)
        invalid('reason', 'กรุณาระบุเหตุผลที่เปลี่ยนผู้อนุมัติระหว่างตรวจ');
      await checkApprover(tx, next.approverUserId, next.evaluatorUserId, a.employeeId);
    }
    const updated = await tx.evaluationAssignment.updateMany({
      where: { id, version: input.version },
      data: { ...next, version: { increment: 1 }, updatedById: actor.userId },
    });
    if (updated.count === 0) throw new AppError('VERSION_CONFLICT');
    if (a.evaluation) {
      // the status read above happened before the period lock: only write if it still holds (final review I1)
      const allowed: EvaluationStatusValue[] = templateChanged
        ? ['PENDING']
        : evaluatorChanged
          ? EVALUATOR_CHANGEABLE
          : APPROVER_CHANGEABLE;
      const written = await tx.evaluation.updateMany({
        where: { id: a.evaluation.id, status: { in: allowed } },
        // bump the version so an open form with the old evaluator/template gets a conflict
        data: { ...(await snapshotNames(tx, next)), version: { increment: 1 } },
      });
      if (written.count === 0)
        throw new AppError('CONFLICT', 'สถานะแบบประเมินเปลี่ยนไปแล้ว กรุณาโหลดข้อมูลใหม่');
      if (next.approverUserId !== a.approverUserId) {
        // a review in progress belongs to the old approver: hand it back as SUBMITTED
        const handedBack = await tx.evaluation.updateMany({
          where: { id: a.evaluation.id, status: 'UNDER_REVIEW' },
          data: { status: 'SUBMITTED' },
        });
        if (handedBack.count > 0) {
          if (!input.reason) invalid('reason', 'กรุณาระบุเหตุผลที่เปลี่ยนผู้อนุมัติระหว่างตรวจ');
          await tx.evaluationStatusHistory.create({
            data: {
              evaluationId: a.evaluation.id,
              fromStatus: 'UNDER_REVIEW',
              toStatus: 'SUBMITTED',
              actorUserId: actor.userId,
              reason: input.reason,
            },
          });
        }
      }
    }
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'ASSIGNMENT_UPDATE',
      module: 'assignment',
      recordId: id,
      previousValue: {
        evaluatorUserId: a.evaluatorUserId,
        approverUserId: a.approverUserId,
        templateVersionId: a.templateVersionId,
      },
      newValue: next,
      reason: input.reason,
    });
  });
}

async function assertAssignmentInScope(tx: Tx, actor: AuthContext, employeeId: string) {
  if (
    !(await tx.employee.count({ where: { AND: [{ id: employeeId }, employeeScopeWhere(actor)] } }))
  ) {
    throw new AppError('NOT_FOUND');
  }
}

const cancelInput = z.object({
  version: z.number().int().min(1),
  reason: z.string().trim().min(1, 'กรุณาระบุเหตุผลที่ยกเลิก').max(1000),
});

export async function cancelAssignment(db: DbClient, actor: AuthContext, id: string, raw: unknown) {
  const input = parseInput(cancelInput, raw);
  await db.$transaction(async (tx) => {
    const a = await loadAssignment(tx, id);
    await lockPeriod(tx, a.periodId);
    await openPeriodFor(tx, a.periodId);
    await assertAssignmentInScope(tx, actor, a.employeeId);
    const status = (a.evaluation?.status ?? 'PENDING') as EvaluationStatusValue;
    if (a.isCancelled || !(TRANSITIONS.CANCEL.from as readonly string[]).includes(status)) {
      throw new AppError('CONFLICT', 'ยกเลิกได้เฉพาะแบบประเมินที่ยังไม่ส่ง หรือถูกส่งกลับแก้ไข');
    }
    const updated = await tx.evaluationAssignment.updateMany({
      where: { id, version: input.version, isCancelled: false },
      data: {
        isCancelled: true,
        cancelReason: input.reason,
        version: { increment: 1 },
        updatedById: actor.userId,
      },
    });
    if (updated.count === 0) throw new AppError('VERSION_CONFLICT');
    if (a.evaluation) {
      const written = await tx.evaluation.updateMany({
        where: { id: a.evaluation.id, status: { in: [...TRANSITIONS.CANCEL.from] } },
        data: { status: TRANSITIONS.CANCEL.to, version: { increment: 1 } },
      });
      if (written.count === 0) throw new AppError('CONFLICT', 'แบบประเมินถูกส่งไปแล้ว ไม่สามารถยกเลิกได้');
      await tx.evaluationStatusHistory.create({
        data: {
          evaluationId: a.evaluation.id,
          fromStatus: status,
          toStatus: TRANSITIONS.CANCEL.to,
          actorUserId: actor.userId,
          reason: input.reason,
        },
      });
    }
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'ASSIGNMENT_CANCEL',
      module: 'assignment',
      recordId: id,
      previousValue: { status },
      newValue: { status: 'CANCELLED' },
      reason: input.reason,
    });
  });
}

export const listAssignmentsQuery = paginationSchema.extend({
  periodId: z
    .uuid()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  search: optionalText,
  departmentId: z
    .uuid()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  status: z
    .enum([
      'PENDING',
      'IN_PROGRESS',
      'SUBMITTED',
      'UNDER_REVIEW',
      'RETURNED',
      'APPROVED',
      'CANCELLED',
    ])
    .optional()
    .or(z.literal('').transform(() => undefined)),
  evaluatorUserId: z
    .uuid()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  includeCancelled: z
    .union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')])
    .optional(),
});

export interface AssignmentListItem {
  id: string;
  periodId: string;
  periodCode: string;
  periodName: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentName: string;
  positionName: string;
  evaluatorUserId: string;
  evaluatorName: string;
  approverUserId: string | null;
  approverName: string | null;
  templateVersionId: string;
  templateName: string;
  versionNo: number;
  dueDate: string;
  evaluationStatus: EvaluationStatusValue;
  isCancelled: boolean;
  version: number;
}

export async function listAssignments(db: DbClient, ctx: AuthContext, raw: unknown) {
  const q = parseInput(listAssignmentsQuery, raw);
  const where: Prisma.EvaluationAssignmentWhereInput = {
    AND: [
      { employee: employeeScopeWhere(ctx) },
      q.periodId ? { periodId: q.periodId } : {},
      q.includeCancelled || q.status === 'CANCELLED' ? {} : { isCancelled: false },
      q.departmentId ? { employee: { departmentId: q.departmentId } } : {},
      q.status ? { evaluation: { status: q.status } } : {},
      q.evaluatorUserId ? { evaluatorUserId: q.evaluatorUserId } : {},
      q.search
        ? {
            employee: {
              OR: [
                { employeeCode: { contains: q.search, mode: 'insensitive' } },
                { firstName: { contains: q.search, mode: 'insensitive' } },
                { lastName: { contains: q.search, mode: 'insensitive' } },
              ],
            },
          }
        : {},
    ],
  };
  const [rows, total] = await Promise.all([
    db.evaluationAssignment.findMany({
      where,
      orderBy: [{ period: { openDate: 'desc' } }, { employee: { employeeCode: 'asc' } }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      include: {
        period: { select: { code: true, name: true } },
        employee: {
          include: { department: { select: { name: true } }, position: { select: { name: true } } },
        },
        evaluator: { select: { displayName: true } },
        approver: { select: { displayName: true } },
        templateVersion: { select: { versionNo: true, template: { select: { name: true } } } },
        evaluation: { select: { status: true } },
      },
    }),
    db.evaluationAssignment.count({ where }),
  ]);
  const items = rows.map((a): AssignmentListItem => ({
    id: a.id,
    periodId: a.periodId,
    periodCode: a.period.code,
    periodName: a.period.name,
    employeeId: a.employeeId,
    employeeCode: a.employee.employeeCode,
    employeeName: `${a.employee.firstName} ${a.employee.lastName}`,
    departmentName: a.employee.department.name,
    positionName: a.employee.position.name,
    evaluatorUserId: a.evaluatorUserId,
    evaluatorName: a.evaluator.displayName,
    approverUserId: a.approverUserId,
    approverName: a.approver?.displayName ?? null,
    templateVersionId: a.templateVersionId,
    templateName: a.templateVersion.template.name,
    versionNo: a.templateVersion.versionNo,
    dueDate: fromDateOnly(a.dueDate),
    evaluationStatus: a.evaluation?.status ?? 'PENDING',
    isCancelled: a.isCancelled,
    version: a.version,
  }));
  return { items, total };
}

/** Active users who may evaluate (role grants evaluation.edit), for pickers. */
export async function listEvaluatorOptions(db: DbClient) {
  const users = await db.user.findMany({
    where: {
      isActive: true,
      roles: {
        some: {
          role: {
            permissions: {
              some: { permission: { code: { in: [EVALUATOR_PERMISSION, SUPER_PERMISSION] } } },
            },
          },
        },
      },
    },
    select: { id: true, displayName: true, employee: { select: { employeeCode: true } } },
    orderBy: { displayName: 'asc' },
  });
  return users.map((u) => ({
    id: u.id,
    displayName: u.displayName,
    employeeCode: u.employee?.employeeCode ?? null,
  }));
}

/** Active users who may approve (role grants evaluation.approve), for pickers. */
export async function listApproverOptions(db: DbClient) {
  const users = await db.user.findMany({
    where: {
      isActive: true,
      roles: {
        some: {
          role: {
            permissions: {
              some: { permission: { code: { in: ['evaluation.approve', SUPER_PERMISSION] } } },
            },
          },
        },
      },
    },
    select: { id: true, displayName: true },
    orderBy: { displayName: 'asc' },
  });
  return users;
}
