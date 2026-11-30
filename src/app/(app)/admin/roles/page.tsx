import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { prisma } from '@/lib/db';
import { requirePageUser } from '@/modules/auth/session';
import { can } from '@/modules/rbac/policy';
import { listRoles } from '@/modules/rbac/service';
import { CreateRoleDialog } from './create-role-dialog';

export default async function RolesPage() {
  const ctx = await requirePageUser('role.view');
  const roles = await listRoles(prisma);
  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Roles & Permissions</h1>
          <p className="text-sm text-muted-foreground">กำหนดสิทธิ์การใช้งานแยกตาม Module และ Action</p>
        </div>
        {can(ctx, 'role.manage') && <CreateRoleDialog />}
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>บทบาท</TableHead>
              <TableHead>รหัส</TableHead>
              <TableHead className="text-right">จำนวนสิทธิ์</TableHead>
              <TableHead className="text-right">ผู้ใช้</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {roles.map((r) => (
              <TableRow key={r.id}>
                <TableCell>
                  <Link
                    href={`/admin/roles/${r.id}`}
                    className="font-medium text-primary hover:underline"
                  >
                    {r.name}
                  </Link>
                  {r.isSystem && (
                    <Badge variant="outline" className="ml-2">
                      ระบบ
                    </Badge>
                  )}
                  {r.description && (
                    <div className="text-xs text-muted-foreground">{r.description}</div>
                  )}
                </TableCell>
                <TableCell className="font-mono text-xs">{r.code}</TableCell>
                <TableCell className="text-right">
                  {r.permissionCodes.includes('system.all') ? 'ทั้งหมด' : r.permissionCodes.length}
                </TableCell>
                <TableCell className="text-right">{r.userCount}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
