import { prisma } from '@/lib/db';
import { searchParamsToObject } from '@/lib/list-query';
import { keepValid } from '@/lib/query-params';
import { IgnoredFilters } from '@/components/ignored-filters';
import { requirePageUser } from '@/modules/auth/session';
import { can } from '@/modules/rbac/policy';
import { dashboardQuery, getDashboard } from '@/modules/reports/dashboard';
import { loadFilterOptions } from '@/modules/reports/facts';
import { DashboardView } from './dashboard-view';

export default async function DashboardPage({ searchParams }: PageProps<'/dashboard'>) {
  const ctx = await requirePageUser('dashboard.view');
  const raw = searchParamsToObject(await searchParams);
  const { query, dropped } = keepValid(dashboardQuery, raw);
  const options = await loadFilterOptions(prisma, ctx);
  const data = await getDashboard(prisma, ctx, query, { options });
  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">สวัสดี {ctx.displayName}</h1>
        <p className="text-sm text-muted-foreground">ภาพรวมการประเมินผลการปฏิบัติงานตามสิทธิ์ของคุณ</p>
      </div>
      <IgnoredFilters keys={dropped} />
      <DashboardView
        data={data}
        options={options}
        query={query}
        canApprove={can(ctx, 'evaluation.approve')}
      />
    </div>
  );
}
