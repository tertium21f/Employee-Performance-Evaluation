import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { AppError, assertUuid, parseInput } from '@/lib/errors';
import { optionalText, paginationSchema } from '@/lib/list-query';
import type { DbClient } from '@/lib/prisma-client';
import { writeAudit } from '@/modules/audit/service';
import { employeeScopeWhere } from '@/modules/organization/scope';
import type { AuthContext } from '@/modules/rbac/policy';
import { assertPeriodEditable, getPeriod, lockPeriod } from './periods';
import { duplicateRuleKeys } from './rules';

type Tx = Prisma.TransactionClient;
type EvaluationStatusValue =
  'PENDING' | 'IN_PROGRESS' | 'SUBMITTED' | 'UNDER_REVIEW' | 'RETURNED' | 'APPROVED' | 'CANCELLED';

// ───────────── Template rules ─────────────

export interface RuleItem {
  id: string;
  departmentId: string | null;
  departmentName: string | null;
  positionId: string | null;
  positionName: string | null;
  templateVersionId: string;
  templateName: string;
  versionNo: number;
  versionStatus: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
}

const rulesInput = z.object({
  version: z.number().int().min(1),
  rules: z
    .array(
      z.object({
        departmentId: z
          .uuid()
          .nullish()
          .transform((v) => v ?? null),
        positionId: z
          .uuid()
          .nullish()
          .transform((v) => v ?? null),
        templateVersionId: z.uuid(),
      }),
    )
    .max(200),
});

export async function listRules(db: DbClient | Tx, periodId: string): Promise<RuleItem[]> {
  assertUuid(periodId);
  const rows = await db.periodTemplateRule.findMany({
    where: { periodId },
    orderBy: { id: 'asc' },
    include: {
      department: { select: { name: true } },
      position: { select: { name: true } },
      templateVersion: {
        select: { versionNo: true, status: true, template: { select: { name: true } } },
      },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    departmentId: r.departmentId,
    departmentName: r.department?.name ?? null,
    positionId: r.positionId,
    positionName: r.position?.name ?? null,
    templateVersionId: r.templateVersionId,
    templateName: r.templateVersion.template.name,
    versionNo: r.templateVersion.versionNo,
    versionStatus: r.templateVersion.status,
  }));
}

const invalid = (path: string, message: string): never => {
  throw new AppError('VALIDATION', message, { [path]: [message] });
};

export async function replaceRules(
  db: DbClient,
  actor: AuthContext,
  periodId: string,
  raw: unknown,
) {
  const input = parseInput(rulesInput, raw);
  return db.$transaction(async (tx) => {
    assertUuid(periodId);
    await lockPeriod(tx, periodId);
    const period = await getPeriod(tx, periodId);
    assertPeriodEditable(period);
    const dup = duplicateRuleKeys(input.rules);
    if (dup.length > 0) invalid(`rules.${dup[0]}`, 'มีกฎสำหรับแผนก/ตำแหน่งนี้แล้ว');
    for (const [i, r] of input.rules.entries()) {
      if (
        r.departmentId &&
        !(await tx.department.findUnique({ where: { id: r.departmentId }, select: { id: true } }))
      )
        invalid(`rules.${i}.departmentId`, 'ไม่พบแผนก');
      if (
        r.positionId &&
        !(await tx.position.findUnique({ where: { id: r.positionId }, select: { id: true } }))
      )
        invalid(`rules.${i}.positionId`, 'ไม่พบตำแหน่ง');
      const v = await tx.templateVersion.findUnique({
        where: { id: r.templateVersionId },
        select: { status: true },
      });
      if (v?.status !== 'PUBLISHED')
        invalid(`rules.${i}.templateVersionId`, 'ต้องเลือกแบบประเมินเวอร์ชันที่เผยแพร่แล้ว');
    }
    const before = await listRules(tx, periodId);
    const locked = await tx.evaluationPeriod.updateMany({
      where: { id: periodId, version: input.version, status: { in: ['DRAFT', 'OPEN'] } },
      data: { version: { increment: 1 }, updatedById: actor.userId },
    });
    if (locked.count === 0) throw new AppError('VERSION_CONFLICT');
    await tx.periodTemplateRule.deleteMany({ where: { periodId } });
    for (const r of input.rules) await tx.periodTemplateRule.create({ data: { periodId, ...r } });
    const after = await listRules(tx, periodId);
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'PERIOD_RULES_UPDATE',
      module: 'period',
      recordId: periodId,
      previousValue: before,
      newValue: after,
    });
    return after;
  });
}

// ───────────── Participants ─────────────

export interface ParticipantItem {
  employeeId: string;
  employeeCode: string;
  name: string;
  departmentId: string;
  departmentName: string;
  positionId: string;
  positionName: string;
  status: 'ACTIVE' | 'INACTIVE' | 'RESIGNED';
  assignment: {
    id: string;
    version: number;
    evaluatorUserId: string;
    evaluatorName: string;
    approverUserId: string | null;
    approverName: string | null;
    templateVersionId: string;
    templateName: string;
    versionNo: number;
    evaluationStatus: EvaluationStatusValue;
  } | null;
}

export const listParticipantsQuery = paginationSchema.extend({
  search: optionalText,
  departmentId: z
    .uuid()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  assigned: z
    .enum(['yes', 'no'])
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

export async function listParticipants(
  db: DbClient,
  ctx: AuthContext,
  periodId: string,
  raw: unknown,
) {
  assertUuid(periodId);
  const q = parseInput(listParticipantsQuery, raw);
  const active = { periodId, isCancelled: false };
  const where: Prisma.PeriodParticipantWhereInput = {
    periodId,
    employee: {
      AND: [
        employeeScopeWhere(ctx),
        q.departmentId ? { departmentId: q.departmentId } : {},
        q.assigned === 'yes' ? { assignments: { some: active } } : {},
        q.assigned === 'no' ? { assignments: { none: active } } : {},
        q.search
          ? {
              OR: [
                { employeeCode: { contains: q.search, mode: 'insensitive' } },
                { firstName: { contains: q.search, mode: 'insensitive' } },
                { lastName: { contains: q.search, mode: 'insensitive' } },
              ],
            }
          : {},
      ],
    },
  };
  const [rows, total] = await Promise.all([
    db.periodParticipant.findMany({
      where,
      orderBy: { employee: { employeeCode: 'asc' } },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      include: {
        employee: {
          include: {
            department: { select: { name: true } },
            position: { select: { name: true } },
            assignments: {
              where: active,
              include: {
                evaluator: { select: { displayName: true } },
                approver: { select: { displayName: true } },
                templateVersion: {
                  select: { versionNo: true, template: { select: { name: true } } },
                },
                evaluation: { select: { status: true } },
              },
            },
          },
        },
      },
    }),
    db.periodParticipant.count({ where }),
  ]);
  const items = rows.map(({ employee: e }): ParticipantItem => {
    const a = e.assignments[0];
    return {
      employeeId: e.id,
      employeeCode: e.employeeCode,
      name: `${e.firstName} ${e.lastName}`,
      departmentId: e.departmentId,
      departmentName: e.department.name,
      positionId: e.positionId,
      positionName: e.position.name,
      status: e.status,
      assignment: a
        ? {
            id: a.id,
            version: a.version,
            evaluatorUserId: a.evaluatorUserId,
            evaluatorName: a.evaluator.displayName,
            approverUserId: a.approverUserId,
            approverName: a.approver?.displayName ?? null,
            templateVersionId: a.templateVersionId,
            templateName: a.templateVersion.template.name,
            versionNo: a.templateVersion.versionNo,
            evaluationStatus: a.evaluation?.status ?? 'PENDING',
          }
        : null,
    };
  });
  return { items, total };
}

const addInput = z
  .object({
    employeeIds: z.array(z.uuid()).max(1000).optional(),
    departmentIds: z.array(z.uuid()).max(100).optional(),
    positionIds: z.array(z.uuid()).max(200).optional(),
    allActive: z.boolean().optional(),
  })
  .refine(
    (v) =>
      !!(v.employeeIds?.length || v.departmentIds?.length || v.positionIds?.length || v.allActive),
    'กรุณาเลือกพนักงาน แผนก หรือตำแหน่ง',
  );

/** Adds ACTIVE employees in the actor's scope; existing participants are skipped. */
export async function addParticipantsTx(
  tx: Tx,
  actor: AuthContext,
  periodId: string,
  employeeIds: string[],
) {
  const existing = new Set(
    (
      await tx.periodParticipant.findMany({
        where: { periodId, employeeId: { in: employeeIds } },
        select: { employeeId: true },
      })
    ).map((p) => p.employeeId),
  );
  const fresh = employeeIds.filter((id) => !existing.has(id));
  if (fresh.length > 0) {
    await tx.periodParticipant.createMany({
      data: fresh.map((employeeId) => ({ periodId, employeeId, addedById: actor.userId })),
      skipDuplicates: true,
    });
  }
  return fresh;
}

export async function addParticipants(
  db: DbClient,
  actor: AuthContext,
  periodId: string,
  raw: unknown,
) {
  const input = parseInput(addInput, raw);
  return db.$transaction(async (tx) => {
    assertUuid(periodId);
    await lockPeriod(tx, periodId);
    assertPeriodEditable(await getPeriod(tx, periodId));
    const scope = employeeScopeWhere(actor);
    const ids = new Set<string>();
    for (const id of input.employeeIds ?? []) {
      const e = await tx.employee.findFirst({
        where: { AND: [{ id }, scope] },
        select: { status: true },
      });
      if (!e) throw new AppError('NOT_FOUND');
      if (e.status !== 'ACTIVE')
        throw new AppError('VALIDATION', 'เพิ่มได้เฉพาะพนักงานที่มีสถานะ ACTIVE', {
          employeeIds: ['พนักงานไม่ ACTIVE'],
        });
      ids.add(id);
    }
    const groups: Prisma.EmployeeWhereInput[] = [];
    if (input.departmentIds?.length) groups.push({ departmentId: { in: input.departmentIds } });
    if (input.positionIds?.length) groups.push({ positionId: { in: input.positionIds } });
    if (input.allActive) groups.push({});
    if (groups.length > 0) {
      const found = await tx.employee.findMany({
        where: { AND: [scope, { status: 'ACTIVE' }, { OR: groups }] },
        select: { id: true },
      });
      for (const e of found) ids.add(e.id);
    }
    const added = await addParticipantsTx(tx, actor, periodId, [...ids]);
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'PERIOD_PARTICIPANTS_ADD',
      module: 'period',
      recordId: periodId,
      newValue: { added: added.length, employeeIds: added },
    });
    return { added: added.length, skipped: ids.size - added.length };
  });
}

export async function removeParticipant(
  db: DbClient,
  actor: AuthContext,
  periodId: string,
  employeeId: string,
) {
  assertUuid(employeeId);
  await db.$transaction(async (tx) => {
    assertUuid(periodId);
    await lockPeriod(tx, periodId);
    assertPeriodEditable(await getPeriod(tx, periodId));
    const found = await tx.periodParticipant.findFirst({
      where: { periodId, employeeId, employee: employeeScopeWhere(actor) },
    });
    if (!found) throw new AppError('NOT_FOUND');
    if (
      (await tx.evaluationAssignment.count({
        where: { periodId, employeeId, isCancelled: false },
      })) > 0
    ) {
      throw new AppError('CONFLICT', 'พนักงานคนนี้มีการมอบหมายผู้ประเมินอยู่ กรุณายกเลิกการมอบหมายก่อน');
    }
    await tx.periodParticipant.delete({ where: { periodId_employeeId: { periodId, employeeId } } });
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'PERIOD_PARTICIPANTS_REMOVE',
      module: 'period',
      recordId: periodId,
      previousValue: { employeeId },
    });
  });
}
