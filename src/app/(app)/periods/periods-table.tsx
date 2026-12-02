'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { DataTable } from '@/components/data-table/data-table';
import { SearchBox, useListNavigation } from '@/components/data-table/list-toolbar';
import { Pagination } from '@/components/data-table/pagination';
import { PeriodStatusBadge } from '@/components/period-status-badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatThaiDate } from '@/lib/dates';
import { PERIOD_STATUS_LABEL } from '@/modules/periods/labels';
import type { PeriodListItem } from '@/modules/periods/periods';
import { PeriodFormDialog } from './period-form-dialog';

export function PeriodsTable(props: {
  items: PeriodListItem[];
  total: number;
  query: { page: number; pageSize: number; search: string; status?: string; year?: number };
  years: number[];
  canCreate: boolean;
}) {
  const router = useRouter();
  const navigate = useListNavigation(usePathname(), { ...props.query }, router.push);
  const [creating, setCreating] = useState(false);
  const columns = useMemo<ColumnDef<PeriodListItem, unknown>[]>(
    () => [
      {
        header: 'รอบการประเมิน',
        cell: ({ row }) => (
          <Link href={`/periods/${row.original.id}`} className="block min-w-48 hover:underline">
            <span className="font-medium text-primary">{row.original.name}</span>
            <span className="block font-mono text-xs text-muted-foreground">
              {row.original.code}
            </span>
          </Link>
        ),
      },
      { header: 'ปี', cell: ({ row }) => row.original.year },
      {
        header: 'เปิด – กำหนดส่ง',
        cell: ({ row }) => (
          <span className="whitespace-nowrap">
            {formatThaiDate(row.original.openDate)} – {formatThaiDate(row.original.dueDate)}
          </span>
        ),
      },
      {
        header: 'ผู้เข้าร่วม / มอบหมายแล้ว',
        cell: ({ row }) => `${row.original.participantCount} / ${row.original.assignmentCount}`,
      },
      { header: 'สถานะ', cell: ({ row }) => <PeriodStatusBadge status={row.original.status} /> },
    ],
    [],
  );
  const select = (
    label: string,
    value: string | undefined,
    options: [string, string][],
    key: 'status' | 'year',
  ) => (
    <Select
      value={value ?? 'all'}
      onValueChange={(v) => navigate({ [key]: v === 'all' ? undefined : v, page: 1 })}
    >
      <SelectTrigger className="sm:w-40" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{`ทุก${label}`}</SelectItem>
        {options.map(([v, l]) => (
          <SelectItem key={v} value={v}>
            {l}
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
          placeholder="ค้นหารหัสหรือชื่อรอบ"
          onSearch={(search) => navigate({ search, page: 1 })}
        />
        <div className="flex flex-col gap-2 sm:flex-row">
          {select(
            'ปี',
            props.query.year ? String(props.query.year) : undefined,
            props.years.map((y) => [String(y), String(y)]),
            'year',
          )}
          {select('สถานะ', props.query.status, Object.entries(PERIOD_STATUS_LABEL), 'status')}
        </div>
        {props.canCreate && (
          <Button onClick={() => setCreating(true)}>
            <Plus />
            สร้างรอบการประเมิน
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
      {creating && <PeriodFormDialog onClose={() => setCreating(false)} />}
    </div>
  );
}
