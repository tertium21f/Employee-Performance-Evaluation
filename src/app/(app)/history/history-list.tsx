'use client';

import { Eye } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { SearchBox, useListNavigation } from '@/components/data-table/list-toolbar';
import { Pagination } from '@/components/data-table/pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { HistoryItem } from '@/modules/evaluations/history';
import { formatThaiDateTime } from '@/modules/evaluations/timeline-format';
import { EVALUATION_STATUS_LABEL } from '@/modules/periods/labels';

const STATUSES = ['IN_PROGRESS', 'SUBMITTED', 'UNDER_REVIEW', 'RETURNED', 'APPROVED'] as const;
const score = (i: HistoryItem) => (i.finalScore === null ? '—' : Number(i.finalScore).toFixed(2));
const grade = (i: HistoryItem) => (i.gradeCode ? `${i.gradeCode} (${i.gradeLabel})` : '—');

function FilterSelect({
  label,
  value,
  all,
  options,
  onChange,
}: {
  label: string;
  value: string | undefined;
  all: string;
  options: { value: string; label: string }[];
  onChange: (v: string | undefined) => void;
}) {
  return (
    <Select value={value ?? 'all'} onValueChange={(v) => onChange(v === 'all' ? undefined : v)}>
      <SelectTrigger className="w-full md:w-40" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{all}</SelectItem>
        {value && !options.some((o) => o.value === value) && (
          // a value from the URL that is not among the viewer's choices: show it so it can be cleared
          <SelectItem value={value}>(ไม่อยู่ในสิทธิ์ของคุณ)</SelectItem>
        )}
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function ViewButton({ item }: { item: HistoryItem }) {
  return (
    <Button asChild size="sm" variant="outline" className="min-h-11 md:min-h-8">
      <Link href={`/history/${item.id}`} aria-label={`ดู ${item.employeeCode} ${item.periodName}`}>
        <Eye />
        ดู
      </Link>
    </Button>
  );
}

export function HistoryList(props: {
  items: HistoryItem[];
  total: number;
  query: {
    page: number;
    pageSize: number;
    search: string;
    status?: string;
    periodId?: string;
    departmentId?: string;
    employeeId?: string;
    year?: number;
  };
  periods: { id: string; name: string }[];
  years: number[];
  departments: { id: string; name: string }[];
}) {
  const router = useRouter();
  const navigate = useListNavigation(usePathname(), { ...props.query }, router.push);
  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center">
        <SearchBox
          initial={props.query.search}
          placeholder="ค้นหาชื่อหรือรหัสพนักงาน"
          onSearch={(search) => navigate({ search, page: 1 })}
        />
        <FilterSelect
          label="ปี"
          value={props.query.year?.toString()}
          all="ทุกปี"
          options={props.years.map((y) => ({ value: String(y), label: String(y + 543) }))}
          onChange={(year) => navigate({ year, page: 1 })}
        />
        <FilterSelect
          label="รอบการประเมิน"
          value={props.query.periodId}
          all="ทุกรอบ"
          options={props.periods.map((p) => ({ value: p.id, label: p.name }))}
          onChange={(periodId) => navigate({ periodId, page: 1 })}
        />
        <FilterSelect
          label="แผนก"
          value={props.query.departmentId}
          all="ทุกแผนก"
          options={props.departments.map((d) => ({ value: d.id, label: d.name }))}
          onChange={(departmentId) => navigate({ departmentId, page: 1 })}
        />
        <FilterSelect
          label="สถานะ"
          value={props.query.status}
          all="ทุกสถานะ"
          options={STATUSES.map((s) => ({ value: s, label: EVALUATION_STATUS_LABEL[s] }))}
          onChange={(status) => navigate({ status, page: 1 })}
        />
      </div>

      {props.query.employeeId && (
        <p className="flex flex-wrap items-center gap-2 text-sm" data-testid="employee-filter">
          แสดงเฉพาะพนักงานคนเดียว
          {props.items[0] && `: ${props.items[0].employeeName} (${props.items[0].employeeCode})`}
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate({ employeeId: undefined, page: 1 })}
          >
            ดูทุกคน
          </Button>
        </p>
      )}
      {props.items.length === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-muted-foreground">
          ไม่พบประวัติการประเมิน
        </p>
      ) : (
        <>
          <div className="grid gap-3 md:hidden">
            {props.items.map((i) => (
              <Card key={i.id} data-testid="history-item">
                <CardContent className="grid gap-2 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium">{i.employeeName}</p>
                      <p className="text-xs text-muted-foreground">
                        <span className="font-mono">{i.employeeCode}</span> · {i.positionName} ·{' '}
                        {i.departmentName}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {i.periodName} · ผู้ประเมิน: {i.evaluatorName}
                      </p>
                    </div>
                    <Badge variant="secondary">{EVALUATION_STATUS_LABEL[i.status]}</Badge>
                  </div>
                  <p>
                    คะแนน {score(i)} · เกรด {grade(i)}
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      {i.templateName} v{i.templateVersionNo}
                      {i.approvedAt && ` · อนุมัติ ${formatThaiDateTime(i.approvedAt)}`}
                    </span>
                    <ViewButton item={i} />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="hidden overflow-x-auto rounded-lg border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>รอบ / แบบประเมิน</TableHead>
                  <TableHead>พนักงาน</TableHead>
                  <TableHead>แผนก / ตำแหน่ง</TableHead>
                  <TableHead>ผู้ประเมิน</TableHead>
                  <TableHead>คะแนนรวม</TableHead>
                  <TableHead>เกรด</TableHead>
                  <TableHead>สถานะ</TableHead>
                  <TableHead>วันที่อนุมัติ</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {props.items.map((i) => (
                  <TableRow key={i.id} data-testid="history-row">
                    <TableCell className="text-sm">
                      {i.periodName}
                      <span className="block text-xs text-muted-foreground">
                        {i.templateName} v{i.templateVersionNo}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="font-medium">{i.employeeName}</span>
                      <span className="block font-mono text-xs text-muted-foreground">
                        {i.employeeCode}
                      </span>
                    </TableCell>
                    <TableCell className="text-sm">
                      {i.departmentName}
                      <span className="block text-xs text-muted-foreground">{i.positionName}</span>
                    </TableCell>
                    <TableCell className="text-sm">{i.evaluatorName}</TableCell>
                    <TableCell className="text-sm tabular-nums">{score(i)}</TableCell>
                    <TableCell className="text-sm">{grade(i)}</TableCell>
                    <TableCell>
                      <Badge variant="secondary">{EVALUATION_STATUS_LABEL[i.status]}</Badge>
                    </TableCell>
                    <TableCell className="text-sm">{formatThaiDateTime(i.approvedAt)}</TableCell>
                    <TableCell className="text-right">
                      <ViewButton item={i} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
      <Pagination
        page={props.query.page}
        pageSize={props.query.pageSize}
        total={props.total}
        onPageChange={(page) => navigate({ page })}
      />
    </div>
  );
}
