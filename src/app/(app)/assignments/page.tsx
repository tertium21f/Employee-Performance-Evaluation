import { prisma } from '@/lib/db';
import { searchParamsToObject } from '@/lib/list-query';
import { listAssignments, listAssignmentsQuery } from '@/modules/assignments/service';
import { requirePageUser } from '@/modules/auth/session';
import { AssignmentsTable } from './assignments-table';

export default async function AssignmentsPage({ searchParams }: PageProps<'/assignments'>) {
  const ctx = await requirePageUser('assignment.view');
  const raw = searchParamsToObject(await searchParams);
  const parsed = listAssignmentsQuery.safeParse(raw);
  const q = parsed.success ? parsed.data : listAssignmentsQuery.parse({});
  const [{ items, total }, periods, departments] = await Promise.all([
    listAssignments(prisma, ctx, q),
    prisma.evaluationPeriod.findMany({
      select: { id: true, name: true },
      orderBy: [{ year: 'desc' }, { openDate: 'desc' }],
    }),
    prisma.department.findMany({
      select: { id: true, name: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
  ]);
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Evaluation Assignments</h1>
        <p className="text-sm text-muted-foreground">
          การมอบหมายผู้ประเมินทุกรอบ — แก้ไขได้ที่แท็บผู้เข้าร่วมของแต่ละรอบ
        </p>
      </div>
      <AssignmentsTable
        items={items}
        total={total}
        query={{
          page: q.page,
          pageSize: q.pageSize,
          search: q.search ?? '',
          periodId: q.periodId,
          departmentId: q.departmentId,
          status: q.status,
        }}
        periods={periods}
        departments={departments}
      />
    </div>
  );
}
