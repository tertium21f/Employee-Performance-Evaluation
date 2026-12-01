import { prisma } from '@/lib/db';
import { searchParamsToObject } from '@/lib/list-query';
import { requirePageUser } from '@/modules/auth/session';
import { can } from '@/modules/rbac/policy';
import { dashboardQuery, getDashboard } from '@/modules/reports/dashboard';
import { loadFilterOptions } from '@/modules/reports/facts';
import { DashboardView } from './dashboard-view';

export default async function DashboardPage({ searchParams }: PageProps<'/dashboard'>) {
  const ctx = await requirePageUser('dashboard.view');
  const raw = searchParamsToObject(await searchParams);
  const parsed = dashboardQuery.safeParse(raw);
  const query = parsed.success ? raw : {};
  const [data, options] = await Promise.all([
    getDashboard(prisma, ctx, query),
    loadFilterOptions(prisma, ctx),
  ]);
  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">สวัสดี {ctx.displayName}</h1>
        <p className="text-sm text-muted-foreground">ภาพรวมการประเมินผลการปฏิบัติงานตามสิทธิ์ของคุณ</p>
      </div>
      <DashboardView
        data={data}
        options={options}
        query={parsed.success ? (query as Record<string, string>) : {}}
        canApprove={can(ctx, 'evaluation.approve')}
      />
    </div>
  );
}
