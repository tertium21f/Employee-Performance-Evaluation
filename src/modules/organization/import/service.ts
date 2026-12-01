import type { Prisma } from '@/generated/prisma/client';
import { fromDateOnly, toDateOnly } from '@/lib/dates';
import { AppError, assertUuid } from '@/lib/errors';
import type { DbClient } from '@/lib/prisma-client';
import { writeAudit } from '@/modules/audit/service';
import type { AuthContext } from '@/modules/rbac/policy';
import { allowedDepartmentIds, employeeScopeWhere } from '../scope';
import { applyPrimarySupervisor, lockReportingLines } from '../supervisors';
import { parseEmployeeRows, type ImportLookups, type ParsedRow, type RawRow } from './parse';
import { readWorkbook } from './read';

type Tx = Prisma.TransactionClient;
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
const PREVIEW_HOURS = 24;
const IMPORT_TYPE = 'EMPLOYEE';

interface StoredRows {
  raw: RawRow[];
  parsed: ParsedRow[];
}

/** Queries run one after another: parallel queries on one transaction client are unsafe with pg. */
export async function loadLookups(db: DbClient | Tx, ctx: AuthContext): Promise<ImportLookups> {
  const departments = await db.department.findMany({
    select: { id: true, code: true, isActive: true },
  });
  const positions = await db.position.findMany({
    select: { id: true, code: true, departmentId: true, isActive: true },
  });
  const employees = await db.employee.findMany({
    select: {
      id: true,
      employeeCode: true,
      departmentId: true,
      positionId: true,
      status: true,
      endDate: true,
    },
  });
  const inScope = await db.employee.findMany({
    where: employeeScopeWhere(ctx),
    select: { id: true },
  });
  const links = await db.employeeSupervisor.findMany({
    where: { isPrimary: true, effectiveTo: null },
    select: {
      employee: { select: { employeeCode: true } },
      supervisor: { select: { employeeCode: true } },
    },
  });
  const visible = new Set(inScope.map((e) => e.id));
  const allowed = allowedDepartmentIds(ctx);
  return {
    departments: new Map(
      departments.map((d) => [d.code.toUpperCase(), { id: d.id, active: d.isActive }]),
    ),
    positions: new Map(
      positions.map((p) => [
        p.code.toUpperCase(),
        { id: p.id, departmentId: p.departmentId, active: p.isActive },
      ]),
    ),
    employees: new Map(
      employees.map((e) => [
        e.employeeCode,
        {
          id: e.id,
          departmentId: e.departmentId,
          positionId: e.positionId,
          inScope: visible.has(e.id),
          active: e.status === 'ACTIVE',
          status: e.status,
          endDate: e.endDate ? fromDateOnly(e.endDate) : null,
        },
      ]),
    ),
    allowedDepartmentIds: allowed ?? 'ALL',
    supervisorOf: new Map(links.map((l) => [l.employee.employeeCode, l.supervisor.employeeCode])),
  };
}

function summarize(rows: ParsedRow[]) {
  return {
    total: rows.length,
    create: rows.filter((r) => r.action === 'CREATE').length,
    update: rows.filter((r) => r.action === 'UPDATE').length,
    errorRows: rows.filter((r) => r.errors.length > 0).length,
  };
}

export async function createImportPreview(
  db: DbClient,
  ctx: AuthContext,
  file: { name: string; bytes: Uint8Array },
): Promise<{ batchId: string }> {
  if (!file.name.toLowerCase().endsWith('.xlsx'))
    throw new AppError('VALIDATION', 'รองรับเฉพาะไฟล์ .xlsx');
  if (file.bytes.byteLength > MAX_IMPORT_BYTES)
    throw new AppError('VALIDATION', 'ไฟล์ต้องมีขนาดไม่เกิน 2 MB');
  const raw = await readWorkbook(file.bytes);
  if (raw.length === 0) throw new AppError('VALIDATION', 'ไม่พบข้อมูลพนักงานในไฟล์');
  const parsed = parseEmployeeRows(raw, await loadLookups(db, ctx));
  const batch = await db.importBatch.create({
    data: {
      type: IMPORT_TYPE,
      fileName: file.name.slice(0, 200),
      rows: { raw, parsed } satisfies StoredRows as unknown as Prisma.InputJsonValue,
      createdById: ctx.userId,
      expiresAt: new Date(Date.now() + PREVIEW_HOURS * 3600 * 1000),
    },
    select: { id: true },
  });
  return { batchId: batch.id };
}

async function batchOf(db: DbClient | Tx, ctx: AuthContext, batchId: string) {
  assertUuid(batchId);
  const batch = await db.importBatch.findFirst({
    where: { id: batchId, createdById: ctx.userId, type: IMPORT_TYPE },
  });
  if (!batch) throw new AppError('NOT_FOUND');
  return { ...batch, stored: batch.rows as unknown as StoredRows };
}

export async function getImportPreview(db: DbClient, ctx: AuthContext, batchId: string) {
  const batch = await batchOf(db, ctx, batchId);
  const rows = [...batch.stored.parsed].sort(
    (a, b) =>
      Number(b.errors.length > 0) - Number(a.errors.length > 0) || a.rowNumber - b.rowNumber,
  );
  return {
    id: batch.id,
    fileName: batch.fileName,
    status: batch.status,
    expiresAt: batch.expiresAt.toISOString(),
    expired: batch.expiresAt.getTime() < Date.now(),
    rows,
    summary: summarize(batch.stored.parsed),
  };
}

/** Re-parses stored rows against current data; a row whose action changed since preview is an error. */
function reparse(stored: StoredRows, lookups: ImportLookups): ParsedRow[] {
  const before = new Map(stored.parsed.map((r) => [r.rowNumber, r.action]));
  return parseEmployeeRows(stored.raw, lookups).map((r) =>
    before.get(r.rowNumber) !== r.action && r.errors.length === 0
      ? {
          ...r,
          action: before.get(r.rowNumber) ?? null, // keep the previewed action so later checks still see the change
          data: null,
          errors: ['ข้อมูลในระบบเปลี่ยนไปหลังการตรวจสอบ (รหัสนี้ถูกเพิ่มหรือลบแล้ว) กรุณาอัปโหลดไฟล์ใหม่'],
        }
      : r,
  );
}

/** All-or-nothing (D-30): re-validates against current data, then applies every row in one transaction. */
export async function confirmImport(db: DbClient, ctx: AuthContext, batchId: string) {
  // Pre-check outside the transaction so a failed re-validation is saved for the preview page.
  const pre = await batchOf(db, ctx, batchId);
  if (pre.status === 'PREVIEW' && pre.expiresAt.getTime() >= Date.now()) {
    const rechecked = reparse(pre.stored, await loadLookups(db, ctx));
    if (rechecked.some((r) => r.errors.length > 0)) {
      await db.importBatch.updateMany({
        where: { id: batchId, status: 'PREVIEW' },
        data: {
          rows: {
            raw: pre.stored.raw,
            parsed: rechecked,
          } satisfies StoredRows as unknown as Prisma.InputJsonValue,
        },
      });
    }
  }
  return db.$transaction(
    async (tx) => {
      const batch = await batchOf(tx, ctx, batchId);
      if (batch.status !== 'PREVIEW') throw new AppError('CONFLICT', 'ไฟล์นี้ถูกนำเข้าไปแล้ว');
      if (batch.expiresAt.getTime() < Date.now()) {
        throw new AppError('CONFLICT', 'รายการตรวจสอบหมดอายุแล้ว กรุณาอัปโหลดไฟล์ใหม่');
      }
      await lockReportingLines(tx);
      const parsed = reparse(batch.stored, await loadLookups(tx, ctx));
      const bad = parsed.filter((r) => r.errors.length > 0 || !r.data);
      if (bad.length > 0) {
        throw new AppError('VALIDATION', `ยังมีข้อผิดพลาด ${bad.length} แถว กรุณาแก้ไขไฟล์แล้วอัปโหลดใหม่`, {
          rows: bad.map((r) => `แถว ${r.rowNumber}: ${r.errors.join(', ')}`),
        });
      }

      const ids = new Map<string, string>();
      let created = 0;
      let updated = 0;
      for (const r of parsed) {
        const d = r.data!;
        const data = {
          firstName: d.firstName,
          lastName: d.lastName,
          nickname: d.nickname,
          departmentId: d.departmentId,
          positionId: d.positionId,
          startDate: toDateOnly(d.startDate),
          endDate: d.endDate === undefined ? undefined : d.endDate ? toDateOnly(d.endDate) : null,
          status: d.status,
          remarks: d.remarks,
          updatedById: ctx.userId,
        };
        if (r.action === 'UPDATE') {
          const e = await tx.employee.update({
            where: { employeeCode: d.employeeCode },
            data: { ...data, version: { increment: 1 } },
            select: { id: true },
          });
          ids.set(d.employeeCode, e.id);
          updated++;
        } else {
          const e = await tx.employee.create({
            data: { ...data, employeeCode: d.employeeCode, createdById: ctx.userId },
            select: { id: true },
          });
          ids.set(d.employeeCode, e.id);
          created++;
        }
      }

      // Supervisors: end every link that changes first, so intermediate states are always a subset
      // of the (cycle-free) final graph, then create the new links.
      const idOf = async (code: string) =>
        ids.get(code) ??
        (
          await tx.employee.findUniqueOrThrow({
            where: { employeeCode: code },
            select: { id: true },
          })
        ).id;
      const changes: { employeeId: string; supervisorId: string; previousId: string | null }[] = [];
      for (const r of parsed) {
        if (!r.data?.primarySupervisorCode) continue;
        const employeeId = ids.get(r.data.employeeCode)!;
        const supervisorId = await idOf(r.data.primarySupervisorCode);
        const current = await tx.employeeSupervisor.findFirst({
          where: { employeeId, isPrimary: true, effectiveTo: null },
        });
        if (current?.supervisorEmployeeId === supervisorId) continue;
        if (current)
          await tx.employeeSupervisor.update({
            where: { id: current.id },
            data: { effectiveTo: new Date() },
          });
        changes.push({
          employeeId,
          supervisorId,
          previousId: current?.supervisorEmployeeId ?? null,
        });
      }
      for (const c of changes) {
        await applyPrimarySupervisor(
          tx,
          ctx.userId,
          c.employeeId,
          c.supervisorId,
          `นำเข้าจาก Excel (${batch.fileName})`,
          { previousSupervisorId: c.previousId },
        );
      }

      const done = await tx.importBatch.updateMany({
        where: { id: batchId, status: 'PREVIEW' },
        data: { status: 'CONFIRMED' },
      });
      if (done.count === 0) throw new AppError('CONFLICT', 'ไฟล์นี้ถูกนำเข้าไปแล้ว');
      await writeAudit(tx, {
        userId: ctx.userId,
        action: 'EMPLOYEE_IMPORT',
        module: 'employee',
        recordId: batchId,
        newValue: { fileName: batch.fileName, created, updated, supervisorChanges: changes.length },
      });
      return { created, updated };
    },
    { timeout: 60_000, maxWait: 10_000 },
  );
}
