import { z } from 'zod';
import { bangkokDateOf } from '@/lib/dates';
import { AppError, parseInput } from '@/lib/errors';
import type { DbClient } from '@/lib/prisma-client';
import type { AuthContext } from '@/modules/rbac/policy';
import { getSetting } from '@/modules/settings/service';
import { compareValues } from './aggregate';
import { gradeOrderFor, loadFacts, reportFilterSchema } from './facts';
import { getDefinition } from './registry';
import { REPORT_META, type ReportResult } from './types';

export const reportQuery = reportFilterSchema.extend({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  sort: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((v) => v || undefined),
  dir: z
    .enum(['asc', 'desc'])
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

/** Runs a report for the viewer: scoped facts → definition → sort → page (or every row for export). */
export async function runReport(
  db: DbClient,
  ctx: AuthContext,
  type: string,
  raw: unknown,
  o: { all?: boolean; lenientSort?: boolean } = {},
): Promise<ReportResult> {
  const def = getDefinition(type);
  const meta = REPORT_META[def.type];
  const q = parseInput(reportQuery, raw);
  const filters = { ...q, ...Object.fromEntries((meta.ignores ?? []).map((k) => [k, undefined])) };
  const facts = await loadFacts(db, ctx, filters, { sections: def.type === 'sections' });
  const precision = await getSetting(db, 'scoring.decimalPrecision');
  const { columns, rows } = def.build({
    facts,
    filters,
    precision,
    gradeOrder: await gradeOrderFor(db, facts),
    today: bangkokDateOf(new Date()),
  });

  const sortable = (key: string | null | undefined) =>
    columns.find((c) => c.key === key && c.sortable !== false);
  // a column can vanish when filters change (trend periods, grade columns): pages fall back to the
  // default order and keep every filter; the API still rejects it (final review I1)
  if (q.sort && !sortable(q.sort) && !o.lenientSort)
    throw new AppError('VALIDATION', undefined, { sort: ['เรียงตามคอลัมน์นี้ไม่ได้'] });
  const requested = q.sort && sortable(q.sort) ? q.sort : undefined;
  const sort = requested ?? meta.defaultSort;
  const dir = (requested && q.dir) || (requested ? 'asc' : meta.defaultDir);
  let sorted = rows;
  if (sort) {
    const col = sortable(sort);
    if (col) {
      sorted = rows
        .map((r, i) => ({ r, i }))
        .sort((a, b) => compareValues(a.r[sort], b.r[sort], dir, col.type) || a.i - b.i)
        .map((x) => x.r);
    }
  }
  const page = o.all ? 1 : q.page;
  const pageSize = o.all ? sorted.length : q.pageSize;
  return {
    type: def.type,
    title: meta.title,
    description: meta.description,
    columns,
    rows: o.all ? sorted : sorted.slice((page - 1) * pageSize, page * pageSize),
    total: sorted.length,
    page,
    pageSize,
    sort: sort ?? null,
    dir,
    basis: q.approvedOnly ? 'APPROVED' : 'SCORED',
    scored: meta.scored,
    precision,
  };
}
