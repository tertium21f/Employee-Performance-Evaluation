import { notFound } from 'next/navigation';
import { PeriodStatusBadge } from '@/components/period-status-badge';
import { prisma } from '@/lib/db';
import { formatThaiDate } from '@/lib/dates';
import { AppError } from '@/lib/errors';
import { requirePageUser } from '@/modules/auth/session';
import { listApproverOptions, listEvaluatorOptions } from '@/modules/assignments/service';
import { getPeriod } from '@/modules/periods/periods';
import { checkReadiness } from '@/modules/periods/readiness';
import { listParticipants, listParticipantsQuery, listRules } from '@/modules/periods/setup';
import { can } from '@/modules/rbac/policy';
import { PeriodInfo } from './period-info';
import { ParticipantsPanel } from './participants-panel';
import { PeriodTabs } from './period-tabs';
import { ReadinessPanel } from './readiness-panel';
import { RulesEditor } from './rules-editor';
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
  const parsed = listParticipantsQuery.safeParse(sp);
  const pq = parsed.success ? parsed.data : listParticipantsQuery.parse({});
  const editable = period.status === 'DRAFT' || period.status === 'OPEN';
  const [rules, participants, readiness, departments, positions, versions, evaluators, approvers] =
    await Promise.all([
      listRules(prisma, id),
      listParticipants(prisma, ctx, id, pq),
      checkReadiness(prisma, id, ctx),
      prisma.department.findMany({
        where: { isActive: true },
        select: { id: true, name: true },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
      prisma.position.findMany({
        where: { isActive: true },
        select: { id: true, name: true },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
      prisma.templateVersion
        .findMany({
          where: { status: 'PUBLISHED' },
          orderBy: [{ template: { code: 'asc' } }, { versionNo: 'desc' }],
          select: { id: true, versionNo: true, template: { select: { code: true, name: true } } },
        })
        .then((rows) =>
          rows.map((r) => ({
            id: r.id,
            versionNo: r.versionNo,
            templateCode: r.template.code,
            templateName: r.template.name,
          })),
        ),
      listEvaluatorOptions(prisma),
      listApproverOptions(prisma),
    ]);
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
          rules: (
            <RulesEditor
              key={period.version}
              periodId={id}
              version={period.version}
              rules={rules}
              departments={departments}
              positions={positions}
              versions={versions}
              editable={editable && can(ctx, 'period.edit')}
            />
          ),
          participants: (
            <ParticipantsPanel
              periodId={id}
              editable={editable}
              perms={{
                addParticipants: can(ctx, 'period.edit'),
                assign: can(ctx, 'assignment.create'),
                edit: can(ctx, 'assignment.edit'),
                cancel: can(ctx, 'assignment.manage'),
              }}
              items={participants.items}
              total={participants.total}
              query={{
                page: pq.page,
                pageSize: pq.pageSize,
                search: pq.search ?? '',
                assigned: pq.assigned,
              }}
              departments={departments}
              positions={positions}
              versions={versions}
              evaluators={evaluators}
              approvers={approvers}
            />
          ),
          readiness: (
            <ReadinessPanel
              periodId={id}
              version={period.version}
              status={period.status}
              readiness={readiness}
              canManage={can(ctx, 'period.manage')}
            />
          ),
        }}
      />
    </div>
  );
}
