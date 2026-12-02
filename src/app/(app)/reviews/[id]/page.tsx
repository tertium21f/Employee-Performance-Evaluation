import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ReviewPanel } from '@/components/evaluation/review-panel';
import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { requirePageUser } from '@/modules/auth/session';
import { getReviewDetail } from '@/modules/evaluations/review-read';

export default async function ReviewPage({ params }: PageProps<'/reviews/[id]'>) {
  const ctx = await requirePageUser('evaluation.approve');
  const { id } = await params;
  const detail = await getReviewDetail(prisma, ctx, id).catch((e: unknown) => {
    if (e instanceof AppError && e.code === 'NOT_FOUND') notFound();
    throw e;
  });
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4">
      <Link href="/reviews" className="text-sm text-muted-foreground hover:underline">
        ← กลับไปรายการตรวจ
      </Link>
      <ReviewPanel key={detail.form.version} detail={detail} />
    </div>
  );
}
