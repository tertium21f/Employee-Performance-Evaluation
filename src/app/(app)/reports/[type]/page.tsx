import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { searchParamsToObject } from '@/lib/list-query';
import { requirePageUser } from '@/modules/auth/session';
import { can } from '@/modules/rbac/policy';
import { loadFilterOptions } from '@/modules/reports/facts';
import { reportQuery, runReport } from '@/modules/reports/run';
import { REPORT_TYPES, type ReportType } from '@/modules/reports/types';
import { ReportView } from './report-view';

export default async function ReportPage({ params, searchParams }: PageProps<'/reports/[type]'>) {
  const ctx = await requirePageUser('report.view');
  const { type } = await params;
  if (!(REPORT_TYPES as readonly string[]).includes(type)) notFound();
  const raw = searchParamsToObject(await searchParams);
  const query = reportQuery.safeParse(raw).success ? raw : {};
  const result = await runReport(prisma, ctx, type, query).catch((e: unknown) => {
    // an unknown sort column falls back to the default order instead of an error page
    if (e instanceof AppError && e.code === 'VALIDATION') return runReport(prisma, ctx, type, {});
    throw e;
  });
  return (
    <div className="grid gap-4">
      <Link href="/reports" className="text-sm text-muted-foreground hover:underline">
        ← รายงานทั้งหมด
      </Link>
      <ReportView
        type={type as ReportType}
        result={result}
        options={await loadFilterOptions(prisma, ctx)}
        query={query as Record<string, string>}
        canExport={can(ctx, 'report.export')}
      />
    </div>
  );
}
