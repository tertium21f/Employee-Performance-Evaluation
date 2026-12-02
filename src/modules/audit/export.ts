import { AppError } from '@/lib/errors';
import type { DbClient } from '@/lib/prisma-client';
import type { AuthContext } from '@/modules/rbac/policy';
import type { ReportColumn } from '@/modules/reports/types';
import { buildReportWorkbook } from '@/modules/reports/xlsx';
import { auditInclude, auditOrder, auditWhere, parseAuditQuery, toAuditItem } from './read';
import { writeAudit } from './service';

import { AUDIT_EXPORT_LIMIT } from './limits';

export { AUDIT_EXPORT_LIMIT };
/** Excel refuses cells longer than 32,767 characters. */
const CELL_MAX = 32_000;

const json = (v: unknown) => {
  if (v === null || v === undefined) return null;
  const s = JSON.stringify(v);
  return s.length > CELL_MAX ? `${s.slice(0, CELL_MAX - 1)}…` : s;
};

const COLUMNS: ReportColumn[] = [
  { key: 'createdAt', header: 'เวลา', type: 'datetime' },
  { key: 'user', header: 'ผู้ใช้', type: 'text' },
  { key: 'action', header: 'Action', type: 'text' },
  { key: 'module', header: 'Module', type: 'text' },
  { key: 'recordId', header: 'Record ID', type: 'text' },
  { key: 'reason', header: 'เหตุผล', type: 'text' },
  { key: 'ip', header: 'IP', type: 'text' },
  { key: 'previousValue', header: 'ค่าก่อน', type: 'text' },
  { key: 'newValue', header: 'ค่าใหม่', type: 'text' },
];

const FILTER_LABEL: Record<string, string> = {
  from: 'ตั้งแต่วันที่',
  to: 'ถึงวันที่',
  userId: 'ผู้ใช้',
  module: 'Module',
  action: 'Action',
  recordId: 'Record ID',
};

/** The filters in words for the conditions sheet — a user is shown by name, not by id. */
async function describeAuditFilters(db: DbClient, filters: Record<string, string | undefined>) {
  const user = filters.userId
    ? await db.user.findUnique({
        where: { id: filters.userId },
        select: { displayName: true, username: true },
      })
    : null;
  return Object.entries(filters)
    .filter(([, v]) => v)
    .map(([k, v]) => ({
      label: FILTER_LABEL[k] ?? k,
      value:
        k === 'userId' ? (user ? `${user.displayName} (${user.username})` : 'ไม่พบผู้ใช้') : String(v),
    }));
}

/** Filtered audit rows as xlsx; the export itself is audited (Requirements §8). */
export async function exportAuditLogs(
  db: DbClient,
  ctx: AuthContext,
  raw: unknown,
  o: { limit?: number } = {},
): Promise<{ bytes: Uint8Array; rowCount: number }> {
  const q = parseAuditQuery(raw);
  const where = auditWhere(q);
  const limit = o.limit ?? AUDIT_EXPORT_LIMIT;
  const count = await db.auditLog.count({ where });
  if (count > limit)
    throw new AppError('VALIDATION', 'ข้อมูลมากเกินไป กรุณากรองช่วงวันที่ให้แคบลง', {
      from: [`ส่งออกได้ครั้งละไม่เกิน ${limit.toLocaleString('th-TH')} รายการ`],
    });
  const rows = (
    await db.auditLog.findMany({ where, include: auditInclude, orderBy: auditOrder })
  ).map(toAuditItem);
  const filters = {
    from: q.from,
    to: q.to,
    userId: q.userId,
    module: q.module,
    action: q.action,
    recordId: q.recordId,
  };
  const now = new Date();
  const bytes = await buildReportWorkbook(
    {
      columns: COLUMNS,
      rows: rows.map((r) => ({
        createdAt: r.createdAt,
        user: r.user ? `${r.user.displayName} (${r.user.username})` : 'ระบบ',
        action: r.action,
        module: r.module,
        recordId: r.recordId,
        reason: r.reason,
        ip: r.ip,
        previousValue: json(r.previousValue),
        newValue: json(r.newValue),
      })),
    },
    {
      title: 'Audit Log',
      filters: await describeAuditFilters(db, filters),
      generatedAt: now,
      generatedBy: ctx.displayName,
      precision: 2,
    },
  );
  await writeAudit(db, {
    userId: ctx.userId,
    action: 'AUDIT_EXPORT',
    module: 'audit',
    newValue: { filters, rowCount: rows.length },
  });
  return { bytes, rowCount: rows.length };
}
