import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { requirePageUser } from '@/modules/auth/session';
import { can } from '@/modules/rbac/policy';
import { listRoles } from '@/modules/rbac/service';
import { PermissionMatrix } from '../permission-matrix';

export default async function RoleDetailPage({ params }: PageProps<'/admin/roles/[id]'>) {
  const ctx = await requirePageUser('role.view');
  const { id } = await params;
  const [roles, permissions] = await Promise.all([
    listRoles(prisma),
    prisma.permission.findMany({
      select: { code: true, module: true, action: true, description: true },
      orderBy: [{ module: 'asc' }, { action: 'asc' }],
    }),
  ]);
  const role = roles.find((r) => r.id === id);
  if (!role) notFound();
  return (
    <PermissionMatrix role={role} permissions={permissions} canManage={can(ctx, 'role.manage')} />
  );
}
