import { prisma } from '@/lib/db';
import { requirePageUser } from '@/modules/auth/session';
import { can } from '@/modules/rbac/policy';
import { listUsersQuery } from '@/modules/users/schemas';
import { listUsers } from '@/modules/users/service';
import { UsersTable } from './users-table';

export default async function UsersPage({ searchParams }: PageProps<'/admin/users'>) {
  const ctx = await requirePageUser('user.view');
  const raw = Object.fromEntries(
    Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
  );
  const parsed = listUsersQuery.safeParse(raw);
  const q = parsed.success ? parsed.data : listUsersQuery.parse({});
  const [{ items, total }, roles, departments] = await Promise.all([
    listUsers(prisma, q),
    prisma.role.findMany({
      select: { id: true, code: true, name: true },
      orderBy: { name: 'asc' },
    }),
    prisma.department.findMany({
      where: { isActive: true },
      select: { id: true, name: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
  ]);

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Users</h1>
        <p className="text-sm text-muted-foreground">จัดการบัญชีผู้ใช้งาน บทบาท และขอบเขตข้อมูล</p>
      </div>
      <UsersTable
        items={items}
        total={total}
        query={{ page: q.page, pageSize: q.pageSize, search: q.search ?? '', active: q.active }}
        roles={roles}
        departments={departments}
        canCreate={can(ctx, 'user.create')}
        canEdit={can(ctx, 'user.edit')}
        canDelete={can(ctx, 'user.delete')}
        currentUserId={ctx.userId}
      />
    </div>
  );
}
