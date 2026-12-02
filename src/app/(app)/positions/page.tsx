import { prisma } from '@/lib/db';
import { searchParamsToObject } from '@/lib/list-query';
import { requirePageUser } from '@/modules/auth/session';
import { listPositions, listPositionsQuery } from '@/modules/organization/positions';
import { can } from '@/modules/rbac/policy';
import { PositionsTable } from './positions-table';

export default async function PositionsPage({ searchParams }: PageProps<'/positions'>) {
  const ctx = await requirePageUser('position.view');
  const raw = searchParamsToObject(await searchParams);
  const parsed = listPositionsQuery.safeParse(raw);
  const q = parsed.success ? parsed.data : listPositionsQuery.parse({});
  const [{ items, total }, departments] = await Promise.all([
    listPositions(prisma, q),
    prisma.department.findMany({
      where: { isActive: true },
      select: { id: true, name: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
  ]);
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Positions</h1>
        <p className="text-sm text-muted-foreground">จัดการตำแหน่งงาน ผูกกับแผนก หรือใช้ได้ทุกแผนก</p>
      </div>
      <PositionsTable
        items={items}
        total={total}
        query={{
          page: q.page,
          pageSize: q.pageSize,
          search: q.search ?? '',
          active: q.active,
          departmentId: q.departmentId,
        }}
        departments={departments}
        canCreate={can(ctx, 'position.create')}
        canEdit={can(ctx, 'position.edit')}
        canDelete={can(ctx, 'position.delete')}
      />
    </div>
  );
}
