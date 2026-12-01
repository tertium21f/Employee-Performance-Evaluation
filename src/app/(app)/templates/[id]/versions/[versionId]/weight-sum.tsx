import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';

/** "รวม x%" — red with an icon unless it is exactly 100 (Design: live weight totals). */
export function WeightSum({
  label,
  sum,
  className,
}: {
  label: string;
  sum: string;
  className?: string;
}) {
  const ok = Number(sum) === 100;
  const shown = String(Number(sum));
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-sm font-medium tabular-nums',
        ok ? 'text-primary' : 'text-destructive',
        className,
      )}
      data-testid="weight-sum"
    >
      {ok ? (
        <CheckCircle2 className="size-4" aria-hidden />
      ) : (
        <AlertCircle className="size-4" aria-hidden />
      )}
      {label} {shown}%{!ok && <span className="sr-only"> (ต้องเท่ากับ 100)</span>}
    </span>
  );
}
