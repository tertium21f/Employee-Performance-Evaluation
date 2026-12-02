import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { requirePageUser } from '@/modules/auth/session';
import { getEvaluationForm } from '@/modules/evaluations/read';
import { getSetting } from '@/modules/settings/service';
import { EvaluationForm } from './evaluation-form';

export default async function EvaluationPage({ params }: PageProps<'/my-evaluations/[id]'>) {
  const ctx = await requirePageUser('evaluation.view');
  const { id } = await params;
  const form = await getEvaluationForm(prisma, ctx, id).catch((e: unknown) => {
    if (e instanceof AppError && e.code === 'NOT_FOUND') notFound();
    throw e;
  });
  let gradeItems = null;
  if (form.scoreVisible && form.editable) {
    const period = await prisma.evaluationPeriod.findUniqueOrThrow({
      where: { id: form.period.id },
      select: { gradingScaleVersionId: true },
    });
    if (period.gradingScaleVersionId) {
      const items = await prisma.gradingScaleItem.findMany({
        where: { versionId: period.gradingScaleVersionId },
        orderBy: { sortOrder: 'asc' },
      });
      gradeItems = items.map((i) => ({
        code: i.code,
        label: i.label,
        minScore: i.minScore.toString(),
        minInclusive: i.minInclusive,
      }));
    }
  }
  return (
    <EvaluationForm
      key={form.version}
      form={form}
      precision={await getSetting(prisma, 'scoring.decimalPrecision')}
      gradeItems={gradeItems}
    />
  );
}
