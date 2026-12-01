import { prisma } from '@/lib/db';
import { searchParamsToObject } from '@/lib/list-query';
import { requirePageUser } from '@/modules/auth/session';
import {
  approverWhere,
  listDepartments,
  listDepartmentsQuery,
} from '@/modules/organization/departments';
import { can } from '@/modules/rbac/policy';
import { DepartmentsTable } from './departments-table';

export default async function DepartmentsPage({ searchParams }: PageProps<'/departments'>) {
  const ctx = await requirePageUser('department.view');
  const raw = searchParamsToObject(await searchParams);
  const parsed = listDepartmentsQuery.safeParse(raw);
  const q = parsed.success ? parsed.data : listDepartmentsQuery.parse({});
  const [{ items, total }, approvers] = await Promise.all([
    listDepartments(prisma, q),
    prisma.user.findMany({
      where: approverWhere,
      select: { id: true, displayName: true },
      orderBy: { displayName: 'asc' },
    }),
  ]);
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Departments</h1>
        <p className="text-sm text-muted-foreground">จัดการแผนกและผู้อนุมัติผลประเมินเริ่มต้นของแต่ละแผนก</p>
      </div>
      <DepartmentsTable
        items={items}
        total={total}
        query={{ page: q.page, pageSize: q.pageSize, search: q.search ?? '', active: q.active }}
        approvers={approvers.map((a) => ({ id: a.id, name: a.displayName }))}
        canCreate={can(ctx, 'department.create')}
        canEdit={can(ctx, 'department.edit')}
        canDelete={can(ctx, 'department.delete')}
      />
    </div>
  );
}
