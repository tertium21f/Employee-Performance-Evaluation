'use client';

import { ClipboardCheck, Eye } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { SearchBox, useListNavigation } from '@/components/data-table/list-toolbar';
import { Pagination } from '@/components/data-table/pagination';
import { EmployeeAvatar } from '@/components/employee-avatar';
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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatThaiDate } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { ReviewQueueFilter, ReviewQueueItem } from '@/modules/evaluations/review-read';
import { formatThaiDateTime } from '@/modules/evaluations/timeline-format';
import { EVALUATION_STATUS_LABEL } from '@/modules/periods/labels';

const FILTERS: [ReviewQueueFilter, string][] = [
  ['TODO', 'รอตรวจ'],
  ['RETURNED', 'ส่งกลับแล้ว'],
  ['APPROVED', 'อนุมัติแล้ว'],
  ['ALL', 'ทั้งหมด'],
];
const toReview = (i: ReviewQueueItem) => i.status === 'SUBMITTED' || i.status === 'UNDER_REVIEW';
const score = (i: ReviewQueueItem) =>
  i.finalScore === null
    ? '—'
    : `${Number(i.finalScore).toFixed(2)}${i.gradeCode ? ` · ${i.gradeCode}` : ''}`;

function Due({ item }: { item: ReviewQueueItem }) {
  return (
    <span className={cn('whitespace-nowrap', item.overdue && 'font-medium text-destructive')}>
      {formatThaiDate(item.approvalDueDate)}
      {item.overdue && ' · เลยกำหนด'}
    </span>
  );
}

function OpenButton({ item }: { item: ReviewQueueItem }) {
  const review = toReview(item);
  const Icon = review ? ClipboardCheck : Eye;
  return (
    <Button
      asChild
      size="sm"
      variant={review ? 'default' : 'outline'}
      className="min-h-11 md:min-h-8"
    >
      <Link
        href={`/reviews/${item.id}`}
        aria-label={`${review ? 'ตรวจ' : 'ดู'} ${item.employeeCode}`}
      >
        <Icon />
        {review ? 'ตรวจ' : 'ดู'}
      </Link>
    </Button>
  );
}

export function ReviewsList(props: {
  items: ReviewQueueItem[];
  total: number;
  query: {
    page: number;
    pageSize: number;
    search: string;
    status: ReviewQueueFilter;
    periodId?: string;
  };
  periods: { id: string; name: string }[];
}) {
  const router = useRouter();
  const navigate = useListNavigation(usePathname(), { ...props.query }, router.push);
  return (
    <div className="grid gap-4">
      <Tabs value={props.query.status} onValueChange={(v) => navigate({ status: v, page: 1 })}>
        <TabsList className="w-full overflow-x-auto md:w-auto">
          {FILTERS.map(([v, label]) => (
            <TabsTrigger key={v} value={v}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <SearchBox
          initial={props.query.search}
          placeholder="ค้นหาชื่อหรือรหัสพนักงาน"
          onSearch={(search) => navigate({ search, page: 1 })}
        />
        {props.periods.length > 1 && (
          <Select
            value={props.query.periodId ?? 'all'}
            onValueChange={(v) => navigate({ periodId: v === 'all' ? undefined : v, page: 1 })}
          >
            <SelectTrigger className="md:w-52" aria-label="รอบการประเมิน">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">ทุกรอบ</SelectItem>
              {props.periods.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {props.items.length === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-muted-foreground">
          ไม่มีแบบประเมินในรายการนี้
        </p>
      ) : (
        <>
          <div className="grid gap-3 md:hidden">
            {props.items.map((i) => (
              <Card key={i.id} data-testid="review-item">
                <CardContent className="grid gap-3">
                  <div className="flex items-start gap-3">
                    <EmployeeAvatar
                      evaluationId={i.id}
                      name={i.employeeName}
                      hasPhoto={i.hasPhoto}
                    />
                    <div className="min-w-0 flex-1">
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
                  <div className="flex flex-wrap justify-between gap-2 text-sm">
                    <span>คะแนน {score(i)}</span>
                    <span className="text-muted-foreground">
                      ส่งเมื่อ {formatThaiDateTime(i.submittedAt)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span>
                      กำหนดอนุมัติ <Due item={i} />
                    </span>
                    <OpenButton item={i} />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="hidden overflow-x-auto rounded-lg border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>พนักงาน</TableHead>
                  <TableHead>รอบ / ผู้ประเมิน</TableHead>
                  <TableHead>ส่งเมื่อ</TableHead>
                  <TableHead>คะแนน</TableHead>
                  <TableHead>สถานะ</TableHead>
                  <TableHead>กำหนดอนุมัติ</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {props.items.map((i) => (
                  <TableRow key={i.id} data-testid="review-row">
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <EmployeeAvatar
                          evaluationId={i.id}
                          name={i.employeeName}
                          hasPhoto={i.hasPhoto}
                        />
                        <span>
                          <span className="font-medium">{i.employeeName}</span>
                          <span className="block font-mono text-xs text-muted-foreground">
                            {i.employeeCode} · {i.departmentName}
                          </span>
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">
                      {i.periodName}
                      <span className="block text-xs text-muted-foreground">{i.evaluatorName}</span>
                    </TableCell>
                    <TableCell className="text-sm">{formatThaiDateTime(i.submittedAt)}</TableCell>
                    <TableCell className="text-sm tabular-nums">{score(i)}</TableCell>
                    <TableCell>
                      <Badge variant="secondary">{EVALUATION_STATUS_LABEL[i.status]}</Badge>
                    </TableCell>
                    <TableCell className="text-sm">
                      <Due item={i} />
                    </TableCell>
                    <TableCell className="text-right">
                      <OpenButton item={i} />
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
