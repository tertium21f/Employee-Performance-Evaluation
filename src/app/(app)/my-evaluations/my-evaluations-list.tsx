'use client';

import { ArrowRight, Eye, Play } from 'lucide-react';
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
import { formatThaiDate } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { MyEvaluationItem } from '@/modules/evaluations/read';
import { EVALUATION_STATUS_LABEL } from '@/modules/periods/labels';

const ACTION = {
  START: { label: 'เริ่มประเมิน', icon: Play, variant: 'default' },
  CONTINUE: { label: 'ทำต่อ', icon: ArrowRight, variant: 'default' },
  VIEW: { label: 'ดูผลประเมิน', icon: Eye, variant: 'outline' },
} as const;

function Progress({ answered, total }: { answered: number; total: number }) {
  const pct = total ? Math.round((answered / total) * 100) : 0;
  return (
    <div className="grid min-w-28 gap-1">
      <div
        className="h-2 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuenow={answered}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-label="ความคืบหน้า"
      >
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="text-xs text-muted-foreground">
        ตอบแล้ว {answered}/{total}
      </span>
    </div>
  );
}

function Due({ item }: { item: MyEvaluationItem }) {
  return (
    <span className={cn('whitespace-nowrap', item.overdue && 'font-medium text-destructive')}>
      {formatThaiDate(item.dueDate)}
      {item.overdue && ' · เลยกำหนด'}
    </span>
  );
}

function ActionButton({ item }: { item: MyEvaluationItem }) {
  const a = ACTION[item.action];
  return (
    <Button asChild size="sm" variant={a.variant}>
      <Link href={`/my-evaluations/${item.id}`} aria-label={`${a.label} ${item.employeeCode}`}>
        <a.icon />
        {a.label}
      </Link>
    </Button>
  );
}

export function MyEvaluationsList(props: {
  items: MyEvaluationItem[];
  total: number;
  query: { page: number; pageSize: number; search: string; status?: string; periodId?: string };
  periods: { id: string; name: string }[];
}) {
  const router = useRouter();
  const navigate = useListNavigation(usePathname(), { ...props.query }, router.push);
  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <SearchBox
          initial={props.query.search}
          placeholder="ค้นหาชื่อหรือรหัสพนักงาน"
          onSearch={(search) => navigate({ search, page: 1 })}
        />
        <Select
          value={props.query.status ?? 'all'}
          onValueChange={(v) => navigate({ status: v === 'all' ? undefined : v, page: 1 })}
        >
          <SelectTrigger className="md:w-44" aria-label="สถานะ">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">ทุกสถานะ</SelectItem>
            {Object.entries(EVALUATION_STATUS_LABEL)
              .filter(([k]) => k !== 'CANCELLED')
              .map(([k, label]) => (
                <SelectItem key={k} value={k}>
                  {label}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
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
          ยังไม่มีแบบประเมินที่ได้รับมอบหมาย
        </p>
      ) : (
        <>
          {/* mobile: one card per person */}
          <div className="grid gap-3 md:hidden">
            {props.items.map((i) => (
              <Card key={i.id} data-testid="my-evaluation">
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
                      <p className="text-xs text-muted-foreground">{i.periodName}</p>
                    </div>
                    <Badge variant="secondary">{EVALUATION_STATUS_LABEL[i.status]}</Badge>
                  </div>
                  <Progress answered={i.answered} total={i.total} />
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span>
                      กำหนดส่ง <Due item={i} />
                    </span>
                    <ActionButton item={i} />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
          {/* desktop / tablet: table */}
          <div className="hidden overflow-x-auto rounded-lg border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>พนักงาน</TableHead>
                  <TableHead>แผนก / ตำแหน่ง</TableHead>
                  <TableHead>รอบ</TableHead>
                  <TableHead>สถานะ</TableHead>
                  <TableHead>ความคืบหน้า</TableHead>
                  <TableHead>แก้ไขล่าสุด</TableHead>
                  <TableHead>กำหนดส่ง</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {props.items.map((i) => (
                  <TableRow key={i.id} data-testid="my-evaluation-row">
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
                            {i.employeeCode}
                          </span>
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">
                      {i.departmentName}
                      <span className="block text-xs text-muted-foreground">{i.positionName}</span>
                    </TableCell>
                    <TableCell className="text-sm">{i.periodName}</TableCell>
                    <TableCell>
                      <Badge variant="secondary">{EVALUATION_STATUS_LABEL[i.status]}</Badge>
                    </TableCell>
                    <TableCell>
                      <Progress answered={i.answered} total={i.total} />
                    </TableCell>
                    <TableCell className="text-sm">
                      {i.lastSavedAt ? formatThaiDate(i.lastSavedAt) : '—'}
                    </TableCell>
                    <TableCell className="text-sm">
                      <Due item={i} />
                    </TableCell>
                    <TableCell className="text-right">
                      <ActionButton item={i} />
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
