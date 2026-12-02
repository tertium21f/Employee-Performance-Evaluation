'use client';

import { AlertCircle, CheckCircle2, CloudOff, Loader2 } from 'lucide-react';
import { EmployeeAvatar } from '@/components/employee-avatar';
import { formatThaiDate } from '@/lib/dates';
import type { SaveState } from '@/lib/autosave';
import { cn } from '@/lib/utils';
import type { EvaluationForm } from '@/modules/evaluations/read';

const time = (d: Date) =>
  d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });

export function SaveStatus({
  state,
  lastSavedAt,
  onRetry,
}: {
  state: SaveState;
  lastSavedAt: string | null;
  onRetry: () => void;
}) {
  const base = 'inline-flex items-center gap-1 text-xs';
  switch (state.kind) {
    case 'saving':
      return (
        <span className={cn(base, 'text-muted-foreground')} data-testid="save-status">
          <Loader2 className="size-3.5 animate-spin" /> กำลังบันทึก…
        </span>
      );
    case 'saved':
      return (
        <span className={cn(base, 'text-primary')} data-testid="save-status">
          <CheckCircle2 className="size-3.5" /> บันทึกแล้ว {time(state.at)}
        </span>
      );
    case 'error':
      return (
        <button
          type="button"
          className={cn(base, 'text-destructive underline-offset-2 hover:underline')}
          onClick={onRetry}
          data-testid="save-status"
        >
          <CloudOff className="size-3.5" /> บันทึกไม่สำเร็จ — ลองอีกครั้ง
        </button>
      );
    case 'conflict':
      return (
        <span className={cn(base, 'text-destructive')} data-testid="save-status">
          <AlertCircle className="size-3.5" /> มีการแก้ไขจากที่อื่น
        </span>
      );
    case 'dirty':
      return (
        <span className={cn(base, 'text-muted-foreground')} data-testid="save-status">
          ยังไม่ได้บันทึก
        </span>
      );
    default:
      return (
        <span className={cn(base, 'text-muted-foreground')} data-testid="save-status">
          {lastSavedAt ? `บันทึกล่าสุด ${time(new Date(lastSavedAt))}` : 'ยังไม่ได้บันทึก'}
        </span>
      );
  }
}

export function FormHeader({
  form,
  answered,
  total,
  status,
}: {
  form: EvaluationForm;
  answered: number;
  total: number;
  status: React.ReactNode;
}) {
  const pct = total ? Math.round((answered / total) * 100) : 0;
  return (
    <div className="sticky top-14 z-10 -mx-4 border-b bg-background/95 px-4 py-3 backdrop-blur md:-mx-6 md:px-6">
      <div className="flex items-start gap-3">
        <EmployeeAvatar
          evaluationId={form.id}
          name={form.employee.name}
          hasPhoto={form.employee.hasPhoto}
        />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">
            {form.employee.name}{' '}
            <span className="font-mono text-sm font-normal text-muted-foreground">
              ({form.employee.code})
            </span>
          </p>
          <p className="text-xs text-muted-foreground">
            {form.employee.positionName} · {form.employee.departmentName}
          </p>
          <p className="text-xs text-muted-foreground">
            {form.period.name} · ผู้ประเมิน: {form.evaluatorName} · {form.template.name} v
            {form.template.versionNo}
          </p>
          <p
            className={cn(
              'text-xs',
              form.period.overdue ? 'font-medium text-destructive' : 'text-muted-foreground',
            )}
          >
            กำหนดส่ง {formatThaiDate(form.period.dueDate)}
            {form.period.overdue && ' · เลยกำหนด'}
          </p>
        </div>
      </div>
      <div className="mt-2 flex items-center gap-3">
        <div
          className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label="ความคืบหน้า"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={answered}
        >
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="text-xs tabular-nums" data-testid="progress-text">
          {answered}/{total}
        </span>
        {status}
      </div>
    </div>
  );
}
