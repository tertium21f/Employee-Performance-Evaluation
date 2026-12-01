'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { MoreHorizontal, Pencil, Plus, Power, Trash2 } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmAction } from '@/components/confirm-action';
import { DataTable } from '@/components/data-table/data-table';
import { ActiveFilter, SearchBox, useListNavigation } from '@/components/data-table/list-toolbar';
import { Pagination } from '@/components/data-table/pagination';
import { ActiveBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ApiError, apiFetch } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';
import type { PositionItem } from '@/modules/organization/positions';
import { PositionFormDialog, type Option } from './position-form-dialog';

type Pending = { kind: 'toggle' | 'delete'; item: PositionItem } | null;

export function PositionsTable(props: {
  items: PositionItem[];
  total: number;
  query: {
    page: number;
    pageSize: number;
    search: string;
    active?: boolean;
    departmentId?: string;
  };
  departments: Option[];
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const navigate = useListNavigation(usePathname(), { ...props.query }, router.push);
  const [editing, setEditing] = useState<PositionItem | 'new' | null>(null);
  const [pending, setPending] = useState<Pending>(null);

  const run = async () => {
    if (!pending) return;
    const { kind, item } = pending;
    try {
      if (kind === 'delete') await apiFetch(`/api/v1/positions/${item.id}`, { method: 'DELETE' });
      else
        await apiFetch(`/api/v1/positions/${item.id}`, {
          method: 'PATCH',
          json: { version: item.version, isActive: !item.isActive },
        });
      toast.success(th.common.saved);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : th.errors.unexpected);
    } finally {
      setPending(null);
    }
  };

  const columns = useMemo<ColumnDef<PositionItem, unknown>[]>(
    () => [
      {
        header: 'รหัส',
        cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span>,
      },
      {
        header: 'ชื่อตำแหน่ง',
        cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
      },
      { header: 'แผนก', cell: ({ row }) => row.original.departmentName ?? 'ทุกแผนก' },
      { header: 'พนักงาน', cell: ({ row }) => row.original.employeeCount },
      {
        header: th.common.status,
        cell: ({ row }) => <ActiveBadge active={row.original.isActive} />,
      },
      {
        id: 'actions',
        header: () => <span className="sr-only">{th.common.actions}</span>,
        cell: ({ row }) =>
          props.canEdit || props.canDelete ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`${th.common.actions} ${row.original.code}`}
                >
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {props.canEdit && (
                  <DropdownMenuItem onSelect={() => setEditing(row.original)}>
                    <Pencil />
                    {th.common.edit}
                  </DropdownMenuItem>
                )}
                {props.canDelete && (
                  <>
                    <DropdownMenuItem
                      onSelect={() => setPending({ kind: 'toggle', item: row.original })}
                    >
                      <Power />
                      {row.original.isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={() => setPending({ kind: 'delete', item: row.original })}
                    >
                      <Trash2 />
                      {th.common.delete}
                    </DropdownMenuItem>
                  </>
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
        <SearchBox
          initial={props.query.search}
          placeholder="ค้นหารหัสหรือชื่อตำแหน่ง"
          onSearch={(search) => navigate({ search, page: 1 })}
        />
        <Select
          value={props.query.departmentId ?? 'all'}
          onValueChange={(v) => navigate({ departmentId: v === 'all' ? undefined : v, page: 1 })}
        >
          <SelectTrigger className="sm:w-48" aria-label="แผนก">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">ทุกแผนก</SelectItem>
            {props.departments.map((d) => (
              <SelectItem key={d.id} value={d.id}>
                {d.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <ActiveFilter
          value={props.query.active}
          onChange={(active) => navigate({ active, page: 1 })}
        />
        {props.canCreate && (
          <Button onClick={() => setEditing('new')}>
            <Plus />
            เพิ่มตำแหน่ง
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
        <PositionFormDialog
          position={editing === 'new' ? null : editing}
          departments={props.departments}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      )}
      <ConfirmAction
        open={!!pending}
        onOpenChange={(o) => !o && setPending(null)}
        title={
          pending?.kind === 'delete'
            ? `ลบตำแหน่ง ${pending.item.name}?`
            : `${pending?.item.isActive ? 'ปิด' : 'เปิด'}ใช้งานตำแหน่ง ${pending?.item.name ?? ''}?`
        }
        description={
          pending?.kind === 'delete'
            ? 'ลบได้เฉพาะตำแหน่งที่ยังไม่ถูกใช้งาน หากมีข้อมูลอ้างอิงให้ปิดใช้งานแทน'
            : 'ตำแหน่งที่ปิดใช้งานจะไม่แสดงเป็นตัวเลือกเมื่อเพิ่มหรือแก้ไขพนักงาน'
        }
        onConfirm={run}
      />
    </div>
  );
}
