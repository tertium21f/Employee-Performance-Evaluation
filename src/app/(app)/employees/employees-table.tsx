'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { FileSpreadsheet, Plus } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { DataTable } from '@/components/data-table/data-table';
import { SearchBox, useListNavigation } from '@/components/data-table/list-toolbar';
import { Pagination } from '@/components/data-table/pagination';
import { EmployeeStatusBadge } from '@/components/employee-status-badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatThaiDate } from '@/lib/dates';
import type { EmployeeListItem } from '@/modules/organization/employees';

interface Option {
  id: string;
  name: string;
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value?: string;
  options: Option[];
  onChange: (v?: string) => void;
}) {
  return (
    <Select value={value ?? 'all'} onValueChange={(v) => onChange(v === 'all' ? undefined : v)}>
      <SelectTrigger className="sm:w-44" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{`ทุก${label}`}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.id} value={o.id}>
            {o.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function EmployeesTable(props: {
  items: EmployeeListItem[];
  total: number;
  query: {
    page: number;
    pageSize: number;
    search: string;
    departmentId?: string;
    positionId?: string;
    status?: string;
  };
  departments: Option[];
  positions: (Option & { departmentId: string | null })[];
  canCreate: boolean;
  canImport: boolean;
}) {
  const router = useRouter();
  const navigate = useListNavigation(usePathname(), { ...props.query }, router.push);
  const positions = props.query.departmentId
    ? props.positions.filter((p) => !p.departmentId || p.departmentId === props.query.departmentId)
    : props.positions;

  const columns = useMemo<ColumnDef<EmployeeListItem, unknown>[]>(
    () => [
      {
        header: 'พนักงาน',
        cell: ({ row }) => (
          <Link href={`/employees/${row.original.id}`} className="block min-w-44 hover:underline">
            <span className="font-medium text-primary">
              {row.original.firstName} {row.original.lastName}
              {row.original.nickname ? ` (${row.original.nickname})` : ''}
            </span>
            <span className="block font-mono text-xs text-muted-foreground">
              {row.original.employeeCode}
            </span>
          </Link>
        ),
      },
      { header: 'แผนก', cell: ({ row }) => row.original.department.name },
      { header: 'ตำแหน่ง', cell: ({ row }) => row.original.position.name },
      { header: 'หัวหน้าหลัก', cell: ({ row }) => row.original.primarySupervisor?.name ?? '—' },
      { header: 'วันเริ่มงาน', cell: ({ row }) => formatThaiDate(row.original.startDate) },
      { header: 'สถานะ', cell: ({ row }) => <EmployeeStatusBadge status={row.original.status} /> },
    ],
    [],
  );

  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <SearchBox
          initial={props.query.search}
          placeholder="ค้นหารหัส ชื่อ นามสกุล หรือชื่อเล่น"
          onSearch={(search) => navigate({ search, page: 1 })}
        />
        <div className="flex flex-col gap-2 sm:flex-row">
          <FilterSelect
            label="แผนก"
            value={props.query.departmentId}
            options={props.departments}
            onChange={(departmentId) => navigate({ departmentId, positionId: undefined, page: 1 })}
          />
          <FilterSelect
            label="ตำแหน่ง"
            value={props.query.positionId}
            options={positions}
            onChange={(positionId) => navigate({ positionId, page: 1 })}
          />
          <FilterSelect
            label="สถานะ"
            value={props.query.status}
            options={[
              { id: 'ACTIVE', name: 'Active' },
              { id: 'INACTIVE', name: 'Inactive' },
              { id: 'RESIGNED', name: 'Resigned' },
            ]}
            onChange={(status) => navigate({ status, page: 1 })}
          />
        </div>
        <div className="flex gap-2">
          {props.canImport && (
            <Button variant="outline" asChild>
              <Link href="/employees/import">
                <FileSpreadsheet />
                นำเข้าจาก Excel
              </Link>
            </Button>
          )}
          {props.canCreate && (
            <Button asChild>
              <Link href="/employees/new">
                <Plus />
                เพิ่มพนักงาน
              </Link>
            </Button>
          )}
        </div>
      </div>
      <DataTable columns={columns} data={props.items} />
      <Pagination
        page={props.query.page}
        pageSize={props.query.pageSize}
        total={props.total}
        onPageChange={(page) => navigate({ page })}
      />
    </div>
  );
}
