import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { requirePageUser } from '@/modules/auth/session';
import { publishIssues } from '@/modules/templates/issues';
import { getVersion } from '@/modules/templates/versions';
import { TemplatePreview } from './template-preview';

export default async function PreviewPage({
  params,
}: PageProps<'/templates/[id]/versions/[versionId]/preview'>) {
  await requirePageUser('template.view');
  const { id, versionId } = await params;
  const version = await getVersion(prisma, versionId).catch((e: unknown) => {
    if (e instanceof AppError && e.code === 'NOT_FOUND') notFound();
    throw e;
  });
  if (version.templateId !== id) notFound();
  return <TemplatePreview version={version} issues={publishIssues(version)} />;
}
