import { prisma } from '@/lib/db';
import { bangkokDateOf } from '@/lib/dates';
import { searchParamsToObject } from '@/lib/list-query';
import { withAuth } from '@/lib/route';
import { writeAudit } from '@/modules/audit/service';
import { getSetting } from '@/modules/settings/service';
import { loadFilterOptions } from '@/modules/reports/facts';
import { reportQuery, runReport } from '@/modules/reports/run';
import { REPORT_META } from '@/modules/reports/types';
import { buildReportWorkbook, describeFilters } from '@/modules/reports/xlsx';

/** Design §13: export needs report.export + scope, and every export is audited with its filters. */
export const GET = withAuth<{ type: string }>(
  { permission: 'report.export' },
  async (request, ctx, { type }) => {
    const raw = searchParamsToObject(new URL(request.url).searchParams);
    const result = await runReport(prisma, ctx, type, raw, { all: true });
    const parsed = reportQuery.parse(raw);
    // record only the filters this report actually applied (trend ignores periodId)
    const q = {
      ...parsed,
      ...Object.fromEntries((REPORT_META[result.type].ignores ?? []).map((k) => [k, undefined])),
    };
    const filters = {
      periodId: q.periodId,
      year: q.year,
      departmentId: q.departmentId,
      positionId: q.positionId,
      evaluatorUserId: q.evaluatorUserId,
      status: q.status,
      approvedOnly: q.approvedOnly,
      sort: result.sort,
      dir: result.dir,
    };
    const now = new Date();
    const bytes = await buildReportWorkbook(result, {
      title: result.title,
      filters: describeFilters(await loadFilterOptions(prisma, ctx), q),
      generatedAt: now,
      generatedBy: ctx.displayName,
      basis: result.basis,
      precision: await getSetting(prisma, 'scoring.decimalPrecision'),
    });
    await writeAudit(prisma, {
      userId: ctx.userId,
      action: 'REPORT_EXPORT',
      module: 'report',
      recordId: result.type,
      newValue: { type: result.type, filters, rowCount: result.total },
    });
    const day = bangkokDateOf(now).replaceAll('-', '');
    return new Response(Buffer.from(bytes), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="report-${result.type}-${day}.xlsx"`,
        'Cache-Control': 'no-store',
      },
    });
  },
);
