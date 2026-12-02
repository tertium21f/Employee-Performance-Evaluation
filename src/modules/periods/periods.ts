import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { fromDateOnly, toDateOnly } from '@/lib/dates';
import { AppError, assertUuid, parseInput } from '@/lib/errors';
import { optionalText, paginationSchema } from '@/lib/list-query';
import type { DbClient } from '@/lib/prisma-client';
import { writeAudit } from '@/modules/audit/service';
import type { AuthContext } from '@/modules/rbac/policy';
import type { PeriodStatusValue } from './labels';
import { dateOrderIssues, periodInput, periodPatch } from './schemas';

type Tx = Prisma.TransactionClient;
const STATUSES = ['DRAFT', 'OPEN', 'CLOSED', 'ARCHIVED'] as const;

export const listPeriodsQuery = paginationSchema.extend({
  search: optionalText,
  status: z
    .enum(STATUSES)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  year: z.coerce
    .number()
    .int()
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

export interface PeriodListItem {
  id: string;
  code: string;
  name: string;
  year: number;
  status: PeriodStatusValue;
  openDate: string;
  dueDate: string;
  approvalDueDate: string;
  participantCount: number;
  assignmentCount: number;
  updatedAt: string;
}
export interface PeriodDetail extends PeriodListItem {
  performanceStart: string;
  performanceEnd: string;
  description: string | null;
  scoreVisibleToEvaluator: boolean | null;
  gradingScaleVersionId: string | null;
  version: number;
  createdAt: string;
}

const select = {
  id: true,
  code: true,
  name: true,
  year: true,
  status: true,
  performanceStart: true,
  performanceEnd: true,
  openDate: true,
  dueDate: true,
  approvalDueDate: true,
  description: true,
  scoreVisibleToEvaluator: true,
  gradingScaleVersionId: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { participants: true, assignments: { where: { isCancelled: false } } } },
} satisfies Prisma.EvaluationPeriodSelect;
type Row = Prisma.EvaluationPeriodGetPayload<{ select: typeof select }>;

const toDetail = (p: Row): PeriodDetail => ({
  id: p.id,
  code: p.code,
  name: p.name,
  year: p.year,
  status: p.status,
  performanceStart: fromDateOnly(p.performanceStart),
  performanceEnd: fromDateOnly(p.performanceEnd),
  openDate: fromDateOnly(p.openDate),
  dueDate: fromDateOnly(p.dueDate),
  approvalDueDate: fromDateOnly(p.approvalDueDate),
  description: p.description,
  scoreVisibleToEvaluator: p.scoreVisibleToEvaluator,
  gradingScaleVersionId: p.gradingScaleVersionId,
  participantCount: p._count.participants,
  assignmentCount: p._count.assignments,
  version: p.version,
  createdAt: p.createdAt.toISOString(),
  updatedAt: p.updatedAt.toISOString(),
});

/**
 * Serialises every write to one period (status changes, rules, participants, assignments) so a close
 * cannot interleave with an assignment being created (final review I4).
 */
export async function lockPeriod(tx: Tx, periodId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`period:${periodId}`}))`;
}

/** Closed and archived periods are read-only everywhere in M7 (Requirements §4.7). */
export function assertPeriodEditable(p: { status: string }): void {
  if (p.status === 'CLOSED' || p.status === 'ARCHIVED') {
    throw new AppError('CONFLICT', 'รอบที่ปิดแล้วแก้ไขไม่ได้');
  }
}

export async function listPeriods(db: DbClient, raw: unknown) {
  const q = parseInput(listPeriodsQuery, raw);
  const where: Prisma.EvaluationPeriodWhereInput = {
    AND: [
      q.status ? { status: q.status } : {},
      q.year ? { year: q.year } : {},
      q.search
        ? {
            OR: [
              { code: { contains: q.search, mode: 'insensitive' } },
              { name: { contains: q.search, mode: 'insensitive' } },
            ],
          }
        : {},
    ],
  };
  const [rows, total] = await Promise.all([
    db.evaluationPeriod.findMany({
      where,
      select,
      orderBy: [{ year: 'desc' }, { openDate: 'desc' }, { code: 'asc' }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
    db.evaluationPeriod.count({ where }),
  ]);
  return { items: rows.map((r): PeriodListItem => toDetail(r)), total };
}

export async function getPeriod(db: DbClient | Tx, id: string): Promise<PeriodDetail> {
  assertUuid(id);
  const p = await db.evaluationPeriod.findUnique({ where: { id }, select });
  if (!p) throw new AppError('NOT_FOUND');
  return toDetail(p);
}

async function assertCodeFree(tx: Tx, code: string, exceptId?: string) {
  const found = await tx.evaluationPeriod.findUnique({ where: { code }, select: { id: true } });
  if (found && found.id !== exceptId) {
    throw new AppError('CONFLICT', 'รหัสรอบการประเมินนี้ถูกใช้แล้ว', { code: ['รหัสซ้ำ'] });
  }
}

const DATE_FIELDS = [
  'performanceStart',
  'performanceEnd',
  'openDate',
  'dueDate',
  'approvalDueDate',
] as const;

export async function createPeriod(db: DbClient, actor: AuthContext, raw: unknown) {
  const input = parseInput(periodInput, raw);
  return db.$transaction(async (tx) => {
    await assertCodeFree(tx, input.code);
    const p = await tx.evaluationPeriod.create({
      data: {
        ...input,
        ...Object.fromEntries(DATE_FIELDS.map((k) => [k, toDateOnly(input[k])])),
        createdById: actor.userId,
        updatedById: actor.userId,
      },
      select: { id: true },
    });
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'PERIOD_CREATE',
      module: 'period',
      recordId: p.id,
      newValue: await getPeriod(tx, p.id),
    });
    return p;
  });
}

const OPEN_EDITABLE = new Set(['version', 'name', 'description', 'scoreVisibleToEvaluator']);

export async function updatePeriod(db: DbClient, actor: AuthContext, id: string, raw: unknown) {
  const input = parseInput(periodPatch, raw);
  await db.$transaction(async (tx) => {
    assertUuid(id);
    await lockPeriod(tx, id);
    const before = await getPeriod(tx, id);
    assertPeriodEditable(before);
    if (before.status === 'OPEN') {
      const locked = Object.keys(input).filter(
        (k) => !OPEN_EDITABLE.has(k) && input[k as keyof typeof input] !== undefined,
      );
      if (locked.length > 0) {
        throw new AppError(
          'VALIDATION',
          'รอบที่เปิดแล้วแก้ได้เฉพาะชื่อ คำอธิบาย และการแสดงคะแนน — เปลี่ยนวันที่ด้วยการขยายกำหนดเวลา',
          Object.fromEntries(locked.map((k) => [k, ['แก้ไม่ได้เมื่อรอบเปิดแล้ว']])),
        );
      }
    }
    const merged = {
      ...before,
      ...Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)),
    };
    const order = dateOrderIssues(merged);
    if (order.length > 0) {
      throw new AppError(
        'VALIDATION',
        order[0]!.message,
        Object.fromEntries(order.map((i) => [i.path, [i.message]])),
      );
    }
    if (input.code && input.code !== before.code) await assertCodeFree(tx, input.code, id);
    const { version, ...fields } = input;
    const updated = await tx.evaluationPeriod.updateMany({
      where: { id, version },
      data: {
        ...fields,
        ...Object.fromEntries(
          DATE_FIELDS.filter((k) => fields[k] !== undefined).map((k) => [
            k,
            toDateOnly(fields[k]!),
          ]),
        ),
        version: { increment: 1 },
        updatedById: actor.userId,
      },
    });
    if (updated.count === 0) throw new AppError('VERSION_CONFLICT');
    // assignments copy the due date when created: keep them in step while the period is a draft (I5)
    if (before.status === 'DRAFT' && fields.dueDate && fields.dueDate !== before.dueDate) {
      await tx.evaluationAssignment.updateMany({
        where: { periodId: id, isCancelled: false },
        data: { dueDate: toDateOnly(fields.dueDate) },
      });
    }
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'PERIOD_UPDATE',
      module: 'period',
      recordId: id,
      previousValue: before,
      newValue: await getPeriod(tx, id),
    });
  });
}

export async function deletePeriod(db: DbClient, actor: AuthContext, id: string) {
  await db.$transaction(async (tx) => {
    assertUuid(id);
    await lockPeriod(tx, id);
    const before = await getPeriod(tx, id);
    if (before.status !== 'DRAFT') {
      throw new AppError('CONFLICT', 'ลบได้เฉพาะรอบที่ยังเป็นร่าง');
    }
    if ((await tx.evaluationAssignment.count({ where: { periodId: id } })) > 0) {
      throw new AppError('CONFLICT', 'รอบนี้มีการมอบหมายผู้ประเมินแล้ว ไม่สามารถลบได้');
    }
    await tx.evaluationPeriod.delete({ where: { id } });
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'PERIOD_DELETE',
      module: 'period',
      recordId: id,
      previousValue: before,
    });
  });
}
