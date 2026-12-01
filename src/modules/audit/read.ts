import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { AppError, parseInput } from '@/lib/errors';
import { paginationSchema } from '@/lib/list-query';
import type { DbClient } from '@/lib/prisma-client';

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .or(z.literal('').transform(() => undefined));
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined);

export const auditQuery = paginationSchema.extend({
  from: day,
  to: day,
  userId: z
    .uuid()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  module: text(60),
  action: text(80),
  recordId: text(100),
});
export type AuditQuery = z.infer<typeof auditQuery>;

export interface AuditItem {
  id: string;
  createdAt: string;
  user: { id: string; username: string; displayName: string } | null;
  action: string;
  module: string;
  recordId: string | null;
  reason: string | null;
  ip: string | null;
  previousValue: unknown;
  newValue: unknown;
}

/** Start of a calendar day in Asia/Bangkok, as an instant. */
const bangkokDayStart = (iso: string, plusDays = 0) => {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + plusDays) - BANGKOK_OFFSET_MS);
};

export function parseAuditQuery(raw: unknown): AuditQuery {
  const q = parseInput(auditQuery, raw);
  if (q.from && q.to && q.from > q.to)
    throw new AppError('VALIDATION', undefined, { to: ['วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม'] });
  return q;
}

/** Date bounds are whole Bangkok days: `to` includes everything up to 23:59:59 of that day. */
export function auditWhere(q: AuditQuery): Prisma.AuditLogWhereInput {
  return {
    ...(q.from || q.to
      ? {
          createdAt: {
            ...(q.from ? { gte: bangkokDayStart(q.from) } : {}),
            ...(q.to ? { lt: bangkokDayStart(q.to, 1) } : {}),
          },
        }
      : {}),
    ...(q.userId ? { userId: q.userId } : {}),
    ...(q.module ? { module: q.module } : {}),
    ...(q.action ? { action: q.action } : {}),
    ...(q.recordId ? { recordId: { contains: q.recordId } } : {}),
  };
}

export const auditInclude = {
  user: { select: { id: true, username: true, displayName: true } },
} as const;

type AuditRow = Prisma.AuditLogGetPayload<{ include: typeof auditInclude }>;

export const toAuditItem = (r: AuditRow): AuditItem => ({
  id: r.id.toString(),
  createdAt: r.createdAt.toISOString(),
  user: r.user,
  action: r.action,
  module: r.module,
  recordId: r.recordId,
  reason: r.reason,
  ip: r.ip,
  previousValue: r.previousValue,
  newValue: r.newValue,
});

export const auditOrder: Prisma.AuditLogOrderByWithRelationInput[] = [
  { createdAt: 'desc' },
  { id: 'desc' },
];

export async function listAuditLogs(db: DbClient, raw: unknown) {
  const q = parseAuditQuery(raw);
  const where = auditWhere(q);
  const [total, rows] = await Promise.all([
    db.auditLog.count({ where }),
    db.auditLog.findMany({
      where,
      include: auditInclude,
      orderBy: auditOrder,
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);
  return { items: rows.map(toAuditItem), total, page: q.page, pageSize: q.pageSize };
}

export async function auditOptions(db: DbClient) {
  const [modules, actions, users] = await Promise.all([
    db.auditLog.findMany({
      distinct: ['module'],
      select: { module: true },
      orderBy: { module: 'asc' },
    }),
    db.auditLog.findMany({
      distinct: ['action'],
      select: { action: true },
      orderBy: { action: 'asc' },
    }),
    db.user.findMany({
      where: { auditLogs: { some: {} } },
      select: { id: true, displayName: true, username: true },
      orderBy: { displayName: 'asc' },
    }),
  ]);
  return {
    modules: modules.map((m) => m.module),
    actions: actions.map((a) => a.action),
    users: users.map((u) => ({ id: u.id, name: `${u.displayName} (${u.username})` })),
  };
}
