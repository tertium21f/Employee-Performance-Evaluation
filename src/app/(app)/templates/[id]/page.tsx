import { notFound } from 'next/navigation';
import { ActiveBadge } from '@/components/status-badge';
import { prisma } from '@/lib/db';
import { formatThaiDate } from '@/lib/dates';
import { AppError } from '@/lib/errors';
import { requirePageUser } from '@/modules/auth/session';
import { can } from '@/modules/rbac/policy';
import { getTemplate } from '@/modules/templates/templates';
import { loadOrgOptions } from '../org-options';
import { TemplateSettings } from './template-settings';
import { VersionsTable } from './versions-table';

export default async function TemplatePage({ params }: PageProps<'/templates/[id]'>) {
  const ctx = await requirePageUser('template.view');
  const { id } = await params;
  const template = await getTemplate(prisma, id).catch((e: unknown) => {
    if (e instanceof AppError && e.code === 'NOT_FOUND') notFound();
    throw e;
  });
  const org = await loadOrgOptions(template);
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
          {template.name} <ActiveBadge active={template.isActive} />
        </h1>
        <p className="text-sm text-muted-foreground">
          <span className="font-mono">{template.code}</span> · คะแนนเต็ม 100 · สร้างโดย{' '}
          {template.createdBy ?? '—'} เมื่อ {formatThaiDate(template.createdAt)}
        </p>
        {template.description && (
          <p className="mt-1 text-sm whitespace-pre-line">{template.description}</p>
        )}
      </div>
      <VersionsTable
        template={template}
        canEdit={can(ctx, 'template.edit')}
        canCreate={can(ctx, 'template.create')}
        canDelete={can(ctx, 'template.delete')}
        canPublish={can(ctx, 'template.publish')}
      />
      <TemplateSettings
        key={template.updatedAt}
        template={template}
        {...org}
        canEdit={can(ctx, 'template.edit')}
        canDelete={can(ctx, 'template.delete')}
      />
    </div>
  );
}
