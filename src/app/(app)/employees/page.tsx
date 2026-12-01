import { prisma } from '@/lib/db';
import { searchParamsToObject } from '@/lib/list-query';
import { requirePageUser } from '@/modules/auth/session';
import { listEmployees, listEmployeesQuery } from '@/modules/organization/employees';
import { can } from '@/modules/rbac/policy';
import { EmployeesTable } from './employees-table';

export default async function EmployeesPage({ searchParams }: PageProps<'/employees'>) {
  const ctx = await requirePageUser('employee.view');
  const raw = searchParamsToObject(await searchParams);
  const parsed = listEmployeesQuery.safeParse(raw);
  const q = parsed.success ? parsed.data : listEmployeesQuery.parse({});
  const [{ items, total }, departments, positions] = await Promise.all([
    listEmployees(prisma, ctx, q),
    prisma.department.findMany({
      select: { id: true, name: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
    prisma.position.findMany({
      select: { id: true, name: true, departmentId: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
  ]);
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Employees</h1>
        <p className="text-sm text-muted-foreground">ข้อมูลพนักงาน แผนก ตำแหน่ง และหัวหน้างาน</p>
      </div>
      <EmployeesTable
        items={items}
        total={total}
        query={{
          page: q.page,
          pageSize: q.pageSize,
          search: q.search ?? '',
          departmentId: q.departmentId,
          positionId: q.positionId,
          status: q.status,
        }}
        departments={departments}
        positions={positions}
        canCreate={can(ctx, 'employee.create')}
        canImport={can(ctx, 'employee.import')}
      />
    </div>
  );
}
