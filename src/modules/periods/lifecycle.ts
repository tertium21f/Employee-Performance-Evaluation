import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { toDateOnly } from '@/lib/dates';
import { AppError, assertUuid, parseInput } from '@/lib/errors';
import type { DbClient } from '@/lib/prisma-client';
import { writeAudit } from '@/modules/audit/service';
import type { AuthContext } from '@/modules/rbac/policy';
import { getSetting } from '@/modules/settings/service';
import type { PeriodStatusValue } from './labels';
import { assertPeriodEditable, getPeriod, lockPeriod } from './periods';
import { checkReadiness, redactReadiness } from './readiness';
import { dateOnly } from './schemas';

type Tx = Prisma.TransactionClient;

const versionInput = z.object({ version: z.number().int().min(1) });
const reasonInput = versionInput.extend({
  reason: z.string().trim().min(1, 'กรุณาระบุเหตุผล').max(1000),
});

async function transition(
  tx: Tx,
  actor: AuthContext,
  id: string,
  version: number,
  from: PeriodStatusValue,
  to: PeriodStatusValue,
  data: Prisma.EvaluationPeriodUncheckedUpdateManyInput = {},
) {
  const updated = await tx.evaluationPeriod.updateMany({
    where: { id, version, status: from },
    data: { ...data, status: to, version: { increment: 1 }, updatedById: actor.userId },
  });
  if (updated.count === 0) throw new AppError('VERSION_CONFLICT');
}

const wrongState = (message: string) => new AppError('CONFLICT', message);

export async function openPeriod(db: DbClient, actor: AuthContext, id: string, raw: unknown) {
  const input = parseInput(versionInput, raw);
  await db.$transaction(async (tx) => {
    assertUuid(id);
    await lockPeriod(tx, id);
    const p = await getPeriod(tx, id);
    if (p.status !== 'DRAFT') throw wrongState('เปิดได้เฉพาะรอบที่ยังเป็นร่าง');
    if (p.version !== input.version) throw new AppError('VERSION_CONFLICT');
    const readiness = await checkReadiness(tx, id);
    if (!readiness.ready) {
      const visible = await redactReadiness(tx, readiness, actor);
      throw new AppError('VALIDATION', `ยังเปิดรอบไม่ได้ — ต้องแก้ ${readiness.issues.length} รายการ`, {
        issues: visible.issues,
      } as unknown as Record<string, string[]>);
    }
    const scale = await tx.gradingScaleVersion.findFirstOrThrow({
      where: { scale: { code: 'DEFAULT' } },
      orderBy: { versionNo: 'desc' },
      select: { id: true },
    });
    const visible =
      p.scoreVisibleToEvaluator ??
      (await getSetting(tx as unknown as DbClient, 'evaluation.scoreVisibleToEvaluator'));
    await transition(tx, actor, id, input.version, 'DRAFT', 'OPEN', {
      gradingScaleVersionId: scale.id,
      scoreVisibleToEvaluator: visible,
    });
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'PERIOD_OPEN',
      module: 'period',
      recordId: id,
      newValue: {
        gradingScaleVersionId: scale.id,
        scoreVisibleToEvaluator: visible,
        ...readiness.summary,
      },
    });
  });
}

export async function closePeriod(db: DbClient, actor: AuthContext, id: string, raw: unknown) {
  const input = parseInput(versionInput, raw);
  await db.$transaction(async (tx) => {
    assertUuid(id);
    await lockPeriod(tx, id);
    const p = await getPeriod(tx, id);
    if (p.status !== 'OPEN') throw wrongState('ปิดได้เฉพาะรอบที่เปิดอยู่');
    await transition(tx, actor, id, input.version, 'OPEN', 'CLOSED');
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'PERIOD_CLOSE',
      module: 'period',
      recordId: id,
    });
  });
}

export async function reopenPeriod(db: DbClient, actor: AuthContext, id: string, raw: unknown) {
  const input = parseInput(reasonInput, raw);
  await db.$transaction(async (tx) => {
    assertUuid(id);
    await lockPeriod(tx, id);
    const p = await getPeriod(tx, id);
    if (p.status !== 'CLOSED') throw wrongState('เปิดกลับได้เฉพาะรอบที่ปิดแล้ว (รอบที่เก็บถาวรเปิดกลับไม่ได้)');
    await transition(tx, actor, id, input.version, 'CLOSED', 'OPEN');
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'PERIOD_REOPEN',
      module: 'period',
      recordId: id,
      reason: input.reason,
    });
  });
}

export async function archivePeriod(db: DbClient, actor: AuthContext, id: string, raw: unknown) {
  const input = parseInput(versionInput, raw);
  await db.$transaction(async (tx) => {
    assertUuid(id);
    await lockPeriod(tx, id);
    const p = await getPeriod(tx, id);
    if (p.status !== 'CLOSED') throw wrongState('เก็บถาวรได้เฉพาะรอบที่ปิดแล้ว');
    await transition(tx, actor, id, input.version, 'CLOSED', 'ARCHIVED');
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'PERIOD_ARCHIVE',
      module: 'period',
      recordId: id,
    });
  });
}

const extendInput = z
  .object({
    version: z.number().int().min(1),
    dueDate: dateOnly.optional(),
    approvalDueDate: dateOnly.optional(),
    reason: z
      .string()
      .trim()
      .max(1000)
      .optional()
      .transform((v) => v || undefined),
  })
  .refine((v) => !!v.dueDate || !!v.approvalDueDate, 'กรุณาระบุกำหนดส่งหรือกำหนดอนุมัติใหม่');

const invalid = (field: string, message: string): never => {
  throw new AppError('VALIDATION', message, { [field]: [message] });
};

export async function extendPeriod(db: DbClient, actor: AuthContext, id: string, raw: unknown) {
  const input = parseInput(extendInput, raw);
  await db.$transaction(async (tx) => {
    assertUuid(id);
    await lockPeriod(tx, id);
    const p = await getPeriod(tx, id);
    assertPeriodEditable(p);
    if (p.status === 'DRAFT') throw wrongState('รอบร่างแก้วันที่ได้โดยตรง ไม่ต้องขยายกำหนดเวลา');
    const dueDate = input.dueDate ?? p.dueDate;
    const approvalDueDate = input.approvalDueDate ?? p.approvalDueDate;
    if (dueDate < p.dueDate) invalid('dueDate', 'กำหนดส่งใหม่ต้องไม่ก่อนกำหนดเดิม');
    if (approvalDueDate < p.approvalDueDate)
      invalid('approvalDueDate', 'กำหนดอนุมัติใหม่ต้องไม่ก่อนกำหนดเดิม');
    if (approvalDueDate < dueDate)
      invalid('approvalDueDate', 'กำหนดอนุมัติต้องไม่ก่อนกำหนดส่ง — ขยายกำหนดอนุมัติด้วย');
    if (!input.reason) invalid('reason', 'กรุณาระบุเหตุผลที่ขยายกำหนดเวลา');
    const updated = await tx.evaluationPeriod.updateMany({
      where: { id, version: input.version, status: 'OPEN' },
      data: {
        dueDate: toDateOnly(dueDate),
        approvalDueDate: toDateOnly(approvalDueDate),
        version: { increment: 1 },
        updatedById: actor.userId,
      },
    });
    if (updated.count === 0) throw new AppError('VERSION_CONFLICT');
    const moved = await tx.evaluationAssignment.updateMany({
      where: { periodId: id, isCancelled: false, dueDate: { lt: toDateOnly(dueDate) } },
      data: { dueDate: toDateOnly(dueDate) },
    });
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'PERIOD_EXTEND',
      module: 'period',
      recordId: id,
      previousValue: { dueDate: p.dueDate, approvalDueDate: p.approvalDueDate },
      newValue: { dueDate, approvalDueDate, assignmentsMoved: moved.count },
      reason: input.reason,
    });
  });
}
