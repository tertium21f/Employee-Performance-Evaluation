import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { requirePageUser } from '@/modules/auth/session';
import { can } from '@/modules/rbac/policy';
import { getVersion } from '@/modules/templates/versions';
import { Builder } from './builder';

export default async function VersionPage({
  params,
}: PageProps<'/templates/[id]/versions/[versionId]'>) {
  const ctx = await requirePageUser('template.view');
  const { id, versionId } = await params;
  const version = await getVersion(prisma, versionId).catch((e: unknown) => {
    if (e instanceof AppError && e.code === 'NOT_FOUND') notFound();
    throw e;
  });
  if (version.templateId !== id) notFound();
  const categories = await prisma.questionCategory.findMany({
    where: { isActive: true },
    select: { id: true, name: true },
    orderBy: { sortOrder: 'asc' },
  });
  const template = await prisma.evaluationTemplate.findUniqueOrThrow({
    where: { id },
    select: { name: true },
  });
  return (
    <Builder
      key={version.version}
      templateName={template.name}
      version={version}
      categories={categories}
      editable={version.status === 'DRAFT' && can(ctx, 'template.edit')}
      canPublish={version.status === 'DRAFT' && can(ctx, 'template.publish')}
      canPickQuestions={can(ctx, 'question.view')}
    />
  );
}
