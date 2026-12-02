import { notFound } from 'next/navigation';
import { ActiveBadge } from '@/components/status-badge';
import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { requirePageUser } from '@/modules/auth/session';
import { getQuestion } from '@/modules/questions/service';
import { can } from '@/modules/rbac/policy';
import { loadEditorData } from '../editor-data';
import { QuestionEditor } from '../question-editor';

export default async function QuestionPage({ params }: PageProps<'/questions/[id]'>) {
  const ctx = await requirePageUser('question.view');
  const { id } = await params;
  const question = await getQuestion(prisma, id).catch((e: unknown) => {
    if (e instanceof AppError && e.code === 'NOT_FOUND') notFound();
    throw e;
  });
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
          {question.title} <ActiveBadge active={question.isActive} />
        </h1>
        <p className="text-sm text-muted-foreground">
          <span className="font-mono">{question.code}</span> · revision {question.revision}
        </p>
      </div>
      <QuestionEditor
        key={question.version}
        question={question}
        {...await loadEditorData(question.category.id)}
        canEdit={can(ctx, 'question.edit')}
        canCreate={can(ctx, 'question.create')}
        canDelete={can(ctx, 'question.delete')}
      />
    </div>
  );
}
