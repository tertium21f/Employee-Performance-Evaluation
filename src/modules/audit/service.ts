import DecimalBase from 'decimal.js';
import type { Prisma } from '@/generated/prisma/client';
import type { DbClient } from '@/lib/prisma-client';

export interface AuditEntry {
  userId: string | null;
  action: string;
  module: string;
  recordId?: string;
  previousValue?: unknown;
  newValue?: unknown;
  reason?: string;
  ip?: string;
}

/** Keys that must never reach the audit log (Spec §8: no passwords, tokens or secrets). */
const SECRET_KEY = /password|hash|token|secret/i;

export function sanitizeForAudit(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'bigint') return value.toString();
  if (DecimalBase.isDecimal(value)) return value.toString();
  if (Array.isArray(value)) return value.map(sanitizeForAudit);
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([k]) => !SECRET_KEY.test(k))
        .map(([k, v]) => [k, sanitizeForAudit(v)]),
    );
  }
  return value;
}

function toJson(value: unknown): Prisma.InputJsonValue | undefined {
  const clean = sanitizeForAudit(value);
  return clean === undefined || clean === null ? undefined : (clean as Prisma.InputJsonValue);
}

export async function writeAudit(
  db: DbClient | Prisma.TransactionClient,
  entry: AuditEntry,
): Promise<void> {
  await db.auditLog.create({
    data: {
      userId: entry.userId,
      action: entry.action,
      module: entry.module,
      recordId: entry.recordId,
      previousValue: toJson(entry.previousValue),
      newValue: toJson(entry.newValue),
      reason: entry.reason,
      ip: entry.ip,
    },
  });
}
