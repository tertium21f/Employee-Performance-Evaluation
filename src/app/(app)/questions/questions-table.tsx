'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { DataTable } from '@/components/data-table/data-table';
import { ActiveFilter, SearchBox, useListNavigation } from '@/components/data-table/list-toolbar';
import { Pagination } from '@/components/data-table/pagination';
import { ActiveBadge } from '@/components/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { QUESTION_TYPE_LABEL } from '@/modules/questions/labels';
import type { QuestionListItem } from '@/modules/questions/service';

interface Option {
  id: string;
  name: string;
}

function Filter({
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

export function QuestionsTable(props: {
  items: QuestionListItem[];
  total: number;
  query: {
    page: number;
    pageSize: number;
    search: string;
    categoryId?: string;
    type?: string;
    active?: boolean;
    departmentId?: string;
  };
  categories: Option[];
  departments: Option[];
  canCreate: boolean;
}) {
  const router = useRouter();
  const navigate = useListNavigation(usePathname(), { ...props.query }, router.push);

  const columns = useMemo<ColumnDef<QuestionListItem, unknown>[]>(
    () => [
      {
        header: 'คำถาม',
        cell: ({ row }) => (
          <Link href={`/questions/${row.original.id}`} className="block min-w-56 hover:underline">
            <span className="font-medium text-primary">{row.original.title}</span>
            <span className="block font-mono text-xs text-muted-foreground">
              {row.original.code}
            </span>
          </Link>
        ),
      },
      { header: 'หมวดหมู่', cell: ({ row }) => row.original.category.name },
      {
        header: 'ชนิด',
        cell: ({ row }) => (
          <Badge variant="outline">{QUESTION_TYPE_LABEL[row.original.type]}</Badge>
        ),
      },
      {
        header: 'เงื่อนไข',
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1 text-xs">
            {row.original.isRequired ? (
              <Badge variant="secondary">บังคับ</Badge>
            ) : (
              <Badge variant="outline">ไม่บังคับ</Badge>
            )}
            {row.original.allowNa && <Badge variant="outline">N/A</Badge>}
          </div>
        ),
      },
      {
        header: 'แผนก',
        cell: ({ row }) =>
          row.original.departmentNames.length ? row.original.departmentNames.join(', ') : 'ทุกแผนก',
      },
      { header: 'ใช้ใน Template', cell: ({ row }) => row.original.usageCount },
      { header: 'สถานะ', cell: ({ row }) => <ActiveBadge active={row.original.isActive} /> },
    ],
    [],
  );

  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <SearchBox
          initial={props.query.search}
          placeholder="ค้นหารหัสหรือหัวข้อคำถาม"
          onSearch={(search) => navigate({ search, page: 1 })}
        />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Filter
            label="หมวดหมู่"
            value={props.query.categoryId}
            options={props.categories}
            onChange={(categoryId) => navigate({ categoryId, page: 1 })}
          />
          <Filter
            label="ชนิด"
            value={props.query.type}
            options={Object.entries(QUESTION_TYPE_LABEL).map(([id, name]) => ({ id, name }))}
            onChange={(type) => navigate({ type, page: 1 })}
          />
          <Filter
            label="แผนก"
            value={props.query.departmentId}
            options={props.departments}
            onChange={(departmentId) => navigate({ departmentId, page: 1 })}
          />
          <ActiveFilter
            value={props.query.active}
            onChange={(active) => navigate({ active, page: 1 })}
          />
        </div>
        {props.canCreate && (
          <Button asChild>
            <Link href="/questions/new">
              <Plus />
              เพิ่มคำถาม
            </Link>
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
    </div>
  );
}
