'use client';

import { ArrowLeft, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ApiError, apiFetch } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';
import type { RoleListItem } from '@/modules/rbac/service';

interface Permission {
  code: string;
  module: string;
  action: string;
  description: string;
}

const ACTION_ORDER = [
  'view',
  'create',
  'edit',
  'delete',
  'submit',
  'approve',
  'publish',
  'reopen',
  'import',
  'export',
  'manage',
  'all',
];

export function PermissionMatrix({
  role,
  permissions,
  canManage,
}: {
  role: RoleListItem;
  permissions: Permission[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState(() => new Set(role.permissionCodes));
  const [busy, setBusy] = useState(false);
  const actions = useMemo(
    () => ACTION_ORDER.filter((a) => permissions.some((p) => p.action === a)),
    [permissions],
  );
  const modules = useMemo(() => {
    const map = new Map<string, Map<string, Permission>>();
    for (const p of permissions) {
      if (!map.has(p.module)) map.set(p.module, new Map());
      map.get(p.module)!.set(p.action, p);
    }
    return [...map.entries()];
  }, [permissions]);
  const dirty = [...selected].sort().join() !== role.permissionCodes.join();
  const readOnly = !canManage;

  const toggle = (code: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(code);
      else next.delete(code);
      return next;
    });

  const save = async () => {
    setBusy(true);
    try {
      await apiFetch(`/api/v1/roles/${role.id}`, {
        method: 'PATCH',
        json: { permissionCodes: [...selected] },
      });
      toast.success(th.common.saved);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : th.errors.unexpected);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    try {
      await apiFetch(`/api/v1/roles/${role.id}`, { method: 'DELETE' });
      toast.success('ลบบทบาทแล้ว');
      router.push('/admin/roles');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : th.errors.unexpected);
    }
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Button variant="ghost" size="sm" asChild className="-ml-2 mb-1">
            <Link href="/admin/roles">
              <ArrowLeft />
              Roles & Permissions
            </Link>
          </Button>
          <h1 className="text-2xl font-semibold tracking-tight">
            {role.name} {role.isSystem && <Badge variant="outline">ระบบ</Badge>}
          </h1>
          <p className="text-sm text-muted-foreground">
            {role.code} · ผู้ใช้ {role.userCount} คน
          </p>
        </div>
        {canManage && (
          <div className="flex gap-2">
            {!role.isSystem && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="outline">
                    <Trash2 />
                    {th.common.delete}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>ลบบทบาท {role.name}?</AlertDialogTitle>
                    <AlertDialogDescription>ลบได้เฉพาะบทบาทที่ไม่มีผู้ใช้</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{th.common.cancel}</AlertDialogCancel>
                    <AlertDialogAction onClick={remove}>{th.common.delete}</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
            <Button onClick={save} disabled={!dirty || busy}>
              {th.common.save}
            </Button>
          </div>
        )}
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="sticky left-0 bg-background">Module</TableHead>
              {actions.map((a) => (
                <TableHead key={a} className="text-center capitalize">
                  {a}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {modules.map(([module, byAction]) => (
              <TableRow key={module}>
                <TableCell className="sticky left-0 bg-background font-medium">{module}</TableCell>
                {actions.map((a) => {
                  const p = byAction.get(a);
                  return (
                    <TableCell key={a} className="text-center">
                      {p && (
                        <Checkbox
                          aria-label={p.description}
                          title={p.description}
                          checked={selected.has(p.code)}
                          disabled={readOnly}
                          onCheckedChange={(c) => toggle(p.code, c === true)}
                        />
                      )}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
