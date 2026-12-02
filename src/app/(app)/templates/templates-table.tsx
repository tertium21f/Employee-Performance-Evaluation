'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { DataTable } from '@/components/data-table/data-table';
import { ActiveFilter, SearchBox, useListNavigation } from '@/components/data-table/list-toolbar';
import { Pagination } from '@/components/data-table/pagination';
import { ActiveBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { VersionStatusBadge } from '@/components/version-status-badge';
import { formatThaiDate } from '@/lib/dates';
import type { TemplateListItem } from '@/modules/templates/templates';
import type { OrgOption, PositionOption } from './org-options';
import { TemplateFormDialog } from './template-form-dialog';

const names = (list: OrgOption[], all: string) =>
  list.length ? list.map((x) => x.name).join(', ') : all;

export function TemplatesTable(props: {
  items: TemplateListItem[];
  total: number;
  query: {
    page: number;
    pageSize: number;
    search: string;
    active?: boolean;
    departmentId?: string;
  };
  departments: OrgOption[];
  positions: PositionOption[];
  canCreate: boolean;
}) {
  const router = useRouter();
  const navigate = useListNavigation(usePathname(), { ...props.query }, router.push);
  const [creating, setCreating] = useState(false);

  const columns = useMemo<ColumnDef<TemplateListItem, unknown>[]>(
    () => [
      {
        header: 'แบบประเมิน',
        cell: ({ row }) => (
          <Link href={`/templates/${row.original.id}`} className="block min-w-56 hover:underline">
            <span className="font-medium text-primary">{row.original.name}</span>
            <span className="block font-mono text-xs text-muted-foreground">
              {row.original.code}
            </span>
          </Link>
        ),
      },
      {
        header: 'เวอร์ชันล่าสุด',
        cell: ({ row }) =>
          row.original.latest ? (
            <span className="flex items-center gap-2 whitespace-nowrap">
              v{row.original.latest.versionNo}{' '}
              <VersionStatusBadge status={row.original.latest.status} />
            </span>
          ) : (
            '—'
          ),
      },
      { header: 'เผยแพร่อยู่', cell: ({ row }) => `${row.original.publishedCount} เวอร์ชัน` },
      {
        header: 'ใช้กับ',
        cell: ({ row }) => (
          <div className="max-w-64 text-sm">
            <div>{names(row.original.departments, 'ทุกแผนก')}</div>
            <div className="text-xs text-muted-foreground">
              {names(row.original.positions, 'ทุกตำแหน่ง')}
            </div>
          </div>
        ),
      },
      { header: 'สถานะ', cell: ({ row }) => <ActiveBadge active={row.original.isActive} /> },
      { header: 'แก้ไขล่าสุด', cell: ({ row }) => formatThaiDate(row.original.updatedAt) },
    ],
    [],
  );

  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <SearchBox
          initial={props.query.search}
          placeholder="ค้นหารหัสหรือชื่อแบบประเมิน"
          onSearch={(search) => navigate({ search, page: 1 })}
        />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Select
            value={props.query.departmentId ?? 'all'}
            onValueChange={(v) => navigate({ departmentId: v === 'all' ? undefined : v, page: 1 })}
          >
            <SelectTrigger className="sm:w-44" aria-label="แผนก">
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
        </div>
        {props.canCreate && (
          <Button onClick={() => setCreating(true)}>
            <Plus />
            สร้างแบบประเมิน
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
      {creating && (
        <TemplateFormDialog
          departments={props.departments}
          positions={props.positions}
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  );
}
