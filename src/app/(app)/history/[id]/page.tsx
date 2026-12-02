import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ReviewPanel } from '@/components/evaluation/review-panel';
import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { requirePageUser } from '@/modules/auth/session';
import { getReviewDetail } from '@/modules/evaluations/review-read';

export default async function HistoryDetailPage({ params }: PageProps<'/history/[id]'>) {
  const ctx = await requirePageUser('evaluation.view');
  const { id } = await params;
  const detail = await getReviewDetail(prisma, ctx, id).catch((e: unknown) => {
    if (e instanceof AppError && e.code === 'NOT_FOUND') notFound();
    throw e;
  });
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4">
      <Link href="/history" className="text-sm text-muted-foreground hover:underline">
        ← กลับไปประวัติการประเมิน
      </Link>
      <ReviewPanel key={detail.form.version} detail={detail} allowReview={false} />
    </div>
  );
}
