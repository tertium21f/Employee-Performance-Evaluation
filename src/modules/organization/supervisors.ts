import type { Prisma } from '@/generated/prisma/client';
import { AppError, assertUuid } from '@/lib/errors';
import type { DbClient } from '@/lib/prisma-client';
import { writeAudit } from '@/modules/audit/service';
import type { AuthContext } from '@/modules/rbac/policy';
import { assertEmployeeInScope, employeeScopeWhere } from './scope';

type Tx = Prisma.TransactionClient;
const MAX_CHAIN = 100;

export interface SupervisorLink {
  id: string;
  supervisor: { id: string; employeeCode: string; name: string };
  isPrimary: boolean;
  effectiveFrom: string;
  effectiveTo: string | null;
}

/** Serialises every reporting-line change (UI and import) so concurrent edits cannot form a cycle. */
export async function lockReportingLines(tx: Tx): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('reporting-lines'))`;
}

/** True if making `supervisorId` the primary supervisor of `employeeId` would close a loop. */
export async function wouldCreateCycle(
  tx: Tx,
  employeeId: string,
  supervisorId: string,
): Promise<boolean> {
  let current: string | null = supervisorId;
  for (let depth = 0; current && depth < MAX_CHAIN; depth++) {
    if (current === employeeId) return true;
    const link: { supervisorEmployeeId: string } | null = await tx.employeeSupervisor.findFirst({
      where: { employeeId: current, isPrimary: true, effectiveTo: null },
      select: { supervisorEmployeeId: true },
    });
    current = link?.supervisorEmployeeId ?? null;
  }
  return current !== null; // chain longer than MAX_CHAIN is treated as a cycle
}

async function assertValidSupervisor(tx: Tx, employeeId: string, supervisorId: string) {
  if (supervisorId === employeeId) {
    throw new AppError('VALIDATION', 'พนักงานเป็นหัวหน้าของตนเองไม่ได้', {
      supervisorEmployeeId: ['เลือกตนเองไม่ได้'],
    });
  }
  const sup = await tx.employee.findUnique({
    where: { id: supervisorId },
    select: { status: true },
  });
  if (!sup || sup.status !== 'ACTIVE') {
    throw new AppError('VALIDATION', 'หัวหน้างานต้องเป็นพนักงานที่ยังทำงานอยู่', {
      supervisorEmployeeId: ['หัวหน้าไม่อยู่ในสถานะ Active'],
    });
  }
}

/**
 * Transaction-level primary supervisor change (also used by Excel import). Ends the current
 * primary link instead of deleting it, so the reporting history is kept.
 */
export async function applyPrimarySupervisor(
  tx: Tx,
  actorId: string,
  employeeId: string,
  supervisorId: string | null,
  reason?: string,
  opts: { previousSupervisorId?: string | null } = {},
): Promise<boolean> {
  const current = await tx.employeeSupervisor.findFirst({
    where: { employeeId, isPrimary: true, effectiveTo: null },
  });
  if ((current?.supervisorEmployeeId ?? null) === supervisorId) return false;
  if (supervisorId) {
    await assertValidSupervisor(tx, employeeId, supervisorId);
    if (await wouldCreateCycle(tx, employeeId, supervisorId)) {
      throw new AppError('VALIDATION', 'การกำหนดนี้ทำให้สายบังคับบัญชาวนกลับมาที่ตัวพนักงานเอง', {
        supervisorEmployeeId: ['สายบังคับบัญชาวนรอบ'],
      });
    }
  }
  const now = new Date();
  if (current)
    await tx.employeeSupervisor.update({ where: { id: current.id }, data: { effectiveTo: now } });
  if (supervisorId) {
    // the same person cannot also remain an additional supervisor
    await tx.employeeSupervisor.updateMany({
      where: {
        employeeId,
        supervisorEmployeeId: supervisorId,
        isPrimary: false,
        effectiveTo: null,
      },
      data: { effectiveTo: now },
    });
    await tx.employeeSupervisor.create({
      data: {
        employeeId,
        supervisorEmployeeId: supervisorId,
        isPrimary: true,
        effectiveFrom: now,
        createdById: actorId,
      },
    });
  }
  await writeAudit(tx, {
    userId: actorId,
    action: supervisorId ? 'SUPERVISOR_ASSIGN' : 'SUPERVISOR_END',
    module: 'employee',
    recordId: employeeId,
    previousValue: {
      primarySupervisorId:
        opts.previousSupervisorId !== undefined
          ? opts.previousSupervisorId
          : (current?.supervisorEmployeeId ?? null),
    },
    newValue: { primarySupervisorId: supervisorId },
    reason,
  });
  return true;
}

export async function setPrimarySupervisor(
  db: DbClient,
  ctx: AuthContext,
  employeeId: string,
  supervisorId: string | null,
  reason?: string,
): Promise<void> {
  await db.$transaction(async (tx) => {
    await lockReportingLines(tx);
    await assertEmployeeInScope(tx, ctx, employeeId);
    if (supervisorId) await assertEmployeeInScope(tx, ctx, supervisorId);
    await applyPrimarySupervisor(tx, ctx.userId, employeeId, supervisorId, reason);
  });
}

export async function addAdditionalSupervisor(
  db: DbClient,
  ctx: AuthContext,
  employeeId: string,
  supervisorId: string,
): Promise<void> {
  await db.$transaction(async (tx) => {
    await assertEmployeeInScope(tx, ctx, employeeId);
    await assertEmployeeInScope(tx, ctx, supervisorId);
    await assertValidSupervisor(tx, employeeId, supervisorId);
    const existing = await tx.employeeSupervisor.count({
      where: { employeeId, supervisorEmployeeId: supervisorId, effectiveTo: null },
    });
    if (existing) throw new AppError('CONFLICT', 'หัวหน้าคนนี้ถูกกำหนดไว้แล้ว');
    await tx.employeeSupervisor.create({
      data: {
        employeeId,
        supervisorEmployeeId: supervisorId,
        isPrimary: false,
        createdById: ctx.userId,
      },
    });
    await writeAudit(tx, {
      userId: ctx.userId,
      action: 'SUPERVISOR_ASSIGN',
      module: 'employee',
      recordId: employeeId,
      newValue: { additionalSupervisorId: supervisorId },
    });
  });
}

export async function endSupervision(
  db: DbClient,
  ctx: AuthContext,
  linkId: string,
  reason?: string,
) {
  assertUuid(linkId);
  await db.$transaction(async (tx) => {
    const link = await tx.employeeSupervisor.findUnique({ where: { id: linkId } });
    if (!link) throw new AppError('NOT_FOUND');
    await assertEmployeeInScope(tx, ctx, link.employeeId);
    if (link.effectiveTo) throw new AppError('CONFLICT', 'ความสัมพันธ์นี้สิ้นสุดไปแล้ว');
    await tx.employeeSupervisor.update({
      where: { id: linkId },
      data: { effectiveTo: new Date() },
    });
    await writeAudit(tx, {
      userId: ctx.userId,
      action: 'SUPERVISOR_END',
      module: 'employee',
      recordId: link.employeeId,
      previousValue: { supervisorId: link.supervisorEmployeeId, isPrimary: link.isPrimary },
      reason,
    });
  });
}

export async function supervisorHistory(
  db: DbClient,
  ctx: AuthContext,
  employeeId: string,
): Promise<SupervisorLink[]> {
  assertUuid(employeeId);
  const rows = await db.employeeSupervisor.findMany({
    where: { employeeId, employee: employeeScopeWhere(ctx) },
    orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
    select: {
      id: true,
      isPrimary: true,
      effectiveFrom: true,
      effectiveTo: true,
      supervisor: { select: { id: true, employeeCode: true, firstName: true, lastName: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    isPrimary: r.isPrimary,
    effectiveFrom: r.effectiveFrom.toISOString(),
    effectiveTo: r.effectiveTo?.toISOString() ?? null,
    supervisor: {
      id: r.supervisor.id,
      employeeCode: r.supervisor.employeeCode,
      name: `${r.supervisor.firstName} ${r.supervisor.lastName}`,
    },
  }));
}
