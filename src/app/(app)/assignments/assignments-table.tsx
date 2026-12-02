'use client';

import type { ColumnDef } from '@tanstack/react-table';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { DataTable } from '@/components/data-table/data-table';
import { SearchBox, useListNavigation } from '@/components/data-table/list-toolbar';
import { Pagination } from '@/components/data-table/pagination';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatThaiDate } from '@/lib/dates';
import type { AssignmentListItem } from '@/modules/assignments/service';
import { EVALUATION_STATUS_LABEL } from '@/modules/periods/labels';

interface Option {
  id: string;
  name: string;
}

export function AssignmentsTable(props: {
  items: AssignmentListItem[];
  total: number;
  query: {
    page: number;
    pageSize: number;
    search: string;
    periodId?: string;
    departmentId?: string;
    status?: string;
  };
  periods: Option[];
  departments: Option[];
}) {
  const router = useRouter();
  const navigate = useListNavigation(usePathname(), { ...props.query }, router.push);
  const columns = useMemo<ColumnDef<AssignmentListItem, unknown>[]>(
    () => [
      {
        header: 'พนักงาน',
        cell: ({ row }) => (
          <span className="block min-w-40">
            <span className="font-medium">{row.original.employeeName}</span>
            <span className="block font-mono text-xs text-muted-foreground">
              {row.original.employeeCode}
            </span>
          </span>
        ),
      },
      {
        header: 'รอบ',
        cell: ({ row }) => (
          <Link
            href={`/periods/${row.original.periodId}?tab=participants`}
            className="text-primary hover:underline"
          >
            {row.original.periodName}
          </Link>
        ),
      },
      { header: 'แผนก', cell: ({ row }) => row.original.departmentName },
      { header: 'ผู้ประเมิน', cell: ({ row }) => row.original.evaluatorName },
      { header: 'ผู้อนุมัติ', cell: ({ row }) => row.original.approverName ?? '—' },
      {
        header: 'Template',
        cell: ({ row }) => `${row.original.templateName} v${row.original.versionNo}`,
      },
      { header: 'กำหนดส่ง', cell: ({ row }) => formatThaiDate(row.original.dueDate) },
      {
        header: 'สถานะ',
        cell: ({ row }) => (
          <Badge variant="secondary">
            {EVALUATION_STATUS_LABEL[row.original.evaluationStatus]}
          </Badge>
        ),
      },
    ],
    [],
  );
  const filter = (
    label: string,
    value: string | undefined,
    options: Option[],
    key: 'periodId' | 'departmentId' | 'status',
  ) => (
    <Select
      value={value ?? 'all'}
      onValueChange={(v) => navigate({ [key]: v === 'all' ? undefined : v, page: 1 })}
    >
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
  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <SearchBox
          initial={props.query.search}
          placeholder="ค้นหารหัสหรือชื่อพนักงาน"
          onSearch={(search) => navigate({ search, page: 1 })}
        />
        <div className="flex flex-col gap-2 sm:flex-row">
          {filter('รอบ', props.query.periodId, props.periods, 'periodId')}
          {filter('แผนก', props.query.departmentId, props.departments, 'departmentId')}
          {filter(
            'สถานะ',
            props.query.status,
            Object.entries(EVALUATION_STATUS_LABEL).map(([id, name]) => ({ id, name })),
            'status',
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
