import { notFound } from 'next/navigation';
import { PeriodStatusBadge } from '@/components/period-status-badge';
import { prisma } from '@/lib/db';
import { formatThaiDate } from '@/lib/dates';
import { AppError } from '@/lib/errors';
import { requirePageUser } from '@/modules/auth/session';
import { getPeriod } from '@/modules/periods/periods';
import { can } from '@/modules/rbac/policy';
import { PeriodInfo } from './period-info';
import { PeriodTabs } from './period-tabs';
import { PERIOD_TABS, type PeriodTab } from './tabs-config';

export default async function PeriodPage({ params, searchParams }: PageProps<'/periods/[id]'>) {
  const ctx = await requirePageUser('period.view');
  const { id } = await params;
  const sp = await searchParams;
  const tab = (PERIOD_TABS.map(([v]) => v) as string[]).includes(String(sp.tab))
    ? (sp.tab as PeriodTab)
    : 'info';
  const period = await getPeriod(prisma, id).catch((e: unknown) => {
    if (e instanceof AppError && e.code === 'NOT_FOUND') notFound();
    throw e;
  });
  const placeholder = <p className="text-sm text-muted-foreground">กำลังพัฒนา</p>;
  return (
    <div className="grid min-w-0 gap-4">
      <div>
        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
          {period.name} <PeriodStatusBadge status={period.status} />
        </h1>
        <p className="text-sm text-muted-foreground">
          <span className="font-mono">{period.code}</span> · ช่วงประเมิน{' '}
          {formatThaiDate(period.performanceStart)} – {formatThaiDate(period.performanceEnd)} ·
          กำหนดส่ง {formatThaiDate(period.dueDate)} · ผู้เข้าร่วม {period.participantCount} คน
          (มอบหมายแล้ว {period.assignmentCount})
        </p>
      </div>
      <PeriodTabs
        tab={tab}
        panels={{
          info: (
            <PeriodInfo
              key={period.version}
              period={period}
              canEdit={can(ctx, 'period.edit')}
              canManage={can(ctx, 'period.manage')}
              canDelete={can(ctx, 'period.delete')}
            />
          ),
          rules: placeholder,
          participants: placeholder,
          readiness: placeholder,
        }}
      />
    </div>
  );
}
