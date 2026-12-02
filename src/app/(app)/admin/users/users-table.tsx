'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { KeyRound, MoreHorizontal, Pencil, Plus, Power, Search } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { DataTable } from '@/components/data-table/data-table';
import { Pagination } from '@/components/data-table/pagination';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ApiError, apiFetch } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';
import type { UserListItem } from '@/modules/users/service';
import { ResetPasswordDialog } from './reset-password-dialog';
import { UserFormDialog, type Option } from './user-form-dialog';

const SCOPE_LABEL = {
  ALL: 'ทุกแผนก',
  DEPARTMENTS: 'บางแผนก',
  ASSIGNED: 'เฉพาะที่ได้รับมอบหมาย',
} as const;

export function UsersTable(props: {
  items: UserListItem[];
  total: number;
  query: { page: number; pageSize: number; search: string; active?: boolean };
  roles: (Option & { code: string })[];
  departments: Option[];
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  currentUserId: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [search, setSearch] = useState(props.query.search);
  const [editing, setEditing] = useState<UserListItem | 'new' | null>(null);
  const [resetting, setResetting] = useState<UserListItem | null>(null);
  const [toggling, setToggling] = useState<UserListItem | null>(null);

  const navigate = (patch: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams();
    const next = {
      page: props.query.page,
      search: props.query.search,
      active: props.query.active === undefined ? undefined : String(props.query.active),
      ...patch,
    };
    for (const [k, v] of Object.entries(next))
      if (v !== undefined && v !== '') params.set(k, String(v));
    router.push(`${pathname}?${params.toString()}`);
  };

  const toggleActive = async () => {
    if (!toggling) return;
    try {
      await apiFetch(`/api/v1/users/${toggling.id}`, {
        method: 'PATCH',
        json: { version: toggling.version, isActive: !toggling.isActive },
      });
      toast.success(th.common.saved);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : th.errors.unexpected);
    } finally {
      setToggling(null);
    }
  };

  const columns = useMemo<ColumnDef<UserListItem, unknown>[]>(
    () => [
      {
        header: 'ชื่อผู้ใช้',
        cell: ({ row }) => (
          <div className="min-w-40">
            <div className="font-medium">{row.original.displayName}</div>
            <div className="text-xs text-muted-foreground">{row.original.username}</div>
          </div>
        ),
      },
      {
        header: 'บทบาท',
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1">
            {row.original.roles.map((r) => (
              <Badge key={r.id} variant="secondary">
                {r.name}
              </Badge>
            ))}
          </div>
        ),
      },
      { header: 'ขอบเขตข้อมูล', cell: ({ row }) => SCOPE_LABEL[row.original.dataScope] },
      {
        header: 'พนักงาน',
        cell: ({ row }) =>
          row.original.employee
            ? `${row.original.employee.employeeCode} ${row.original.employee.name}`
            : '—',
      },
      {
        header: th.common.status,
        cell: ({ row }) =>
          row.original.isActive ? (
            <Badge className="bg-primary/10 text-primary hover:bg-primary/10">
              {th.common.active}
            </Badge>
          ) : (
            <Badge variant="outline">{th.common.inactive}</Badge>
          ),
      },
      {
        header: 'เข้าระบบล่าสุด',
        cell: ({ row }) =>
          row.original.lastLoginAt
            ? new Date(row.original.lastLoginAt).toLocaleString('th-TH', {
                timeZone: 'Asia/Bangkok',
              })
            : '—',
      },
      {
        id: 'actions',
        header: () => <span className="sr-only">{th.common.actions}</span>,
        cell: ({ row }) =>
          props.canEdit ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`${th.common.actions} ${row.original.username}`}
                >
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setEditing(row.original)}>
                  <Pencil />
                  {th.common.edit}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setResetting(row.original)}>
                  <KeyRound />
                  รีเซ็ตรหัสผ่าน
                </DropdownMenuItem>
                {props.canDelete && (
                  <DropdownMenuItem
                    variant={row.original.isActive ? 'destructive' : 'default'}
                    onSelect={() => setToggling(row.original)}
                  >
                    <Power />
                    {row.original.isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null,
      },
    ],
    [props.canEdit, props.canDelete],
  );

  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <form
          className="relative flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            navigate({ search, page: 1 });
          }}
        >
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`${th.common.search}ชื่อผู้ใช้หรือชื่อที่แสดง`}
            className="pl-8"
            aria-label={th.common.search}
          />
        </form>
        <Select
          value={props.query.active === undefined ? 'all' : String(props.query.active)}
          onValueChange={(v) => navigate({ active: v === 'all' ? undefined : v, page: 1 })}
        >
          <SelectTrigger className="sm:w-40" aria-label={th.common.status}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">ทุกสถานะ</SelectItem>
            <SelectItem value="true">{th.common.active}</SelectItem>
            <SelectItem value="false">{th.common.inactive}</SelectItem>
          </SelectContent>
        </Select>
        {props.canCreate && (
          <Button onClick={() => setEditing('new')}>
            <Plus />
            เพิ่มผู้ใช้
          </Button>
        )}
      </div>

      <DataTable columns={columns} data={props.items} />
      <Pagination
        page={props.query.page}
        pageSize={props.query.pageSize}
        total={props.total}
        onPageChange={(page) => navigate({ page })}
      />

      {editing && (
        <UserFormDialog
          user={editing === 'new' ? null : editing}
          roles={props.roles}
          departments={props.departments}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      )}
      {resetting && <ResetPasswordDialog user={resetting} onClose={() => setResetting(null)} />}

      <AlertDialog open={!!toggling} onOpenChange={(o) => !o && setToggling(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{toggling?.isActive ? 'ปิดใช้งานผู้ใช้' : 'เปิดใช้งานผู้ใช้'}</AlertDialogTitle>
            <AlertDialogDescription>
              {toggling?.isActive
                ? `${toggling.displayName} จะถูกออกจากระบบทันทีและเข้าสู่ระบบไม่ได้จนกว่าจะเปิดใช้งานอีกครั้ง`
                : `${toggling?.displayName} จะเข้าสู่ระบบได้อีกครั้ง`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{th.common.cancel}</AlertDialogCancel>
            <AlertDialogAction onClick={toggleActive}>{th.common.confirm}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
