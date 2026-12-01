import { prisma } from '@/lib/db';
import { searchParamsToObject } from '@/lib/list-query';
import { requirePageUser } from '@/modules/auth/session';
import { listQuestions, listQuestionsQuery } from '@/modules/questions/service';
import { can } from '@/modules/rbac/policy';
import { QuestionsTable } from './questions-table';

export default async function QuestionsPage({ searchParams }: PageProps<'/questions'>) {
  const ctx = await requirePageUser('question.view');
  const raw = searchParamsToObject(await searchParams);
  const parsed = listQuestionsQuery.safeParse(raw);
  const q = parsed.success ? parsed.data : listQuestionsQuery.parse({});
  const [{ items, total }, categories, departments] = await Promise.all([
    listQuestions(prisma, q),
    prisma.questionCategory.findMany({
      select: { id: true, name: true },
      orderBy: { sortOrder: 'asc' },
    }),
    prisma.department.findMany({
      select: { id: true, name: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
  ]);
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Question Bank</h1>
        <p className="text-sm text-muted-foreground">คลังคำถามที่นำไปใช้ในแบบประเมินได้หลายชุด</p>
      </div>
      <QuestionsTable
        items={items}
        total={total}
        query={{
          page: q.page,
          pageSize: q.pageSize,
          search: q.search ?? '',
          categoryId: q.categoryId,
          type: q.type,
          active: q.active,
          departmentId: q.departmentId,
        }}
        categories={categories}
        departments={departments}
        canCreate={can(ctx, 'question.create')}
      />
    </div>
  );
}
