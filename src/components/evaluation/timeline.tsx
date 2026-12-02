import type { TimelineEntry } from '@/modules/evaluations/review-read';
import { describeEntry, formatThaiDateTime } from '@/modules/evaluations/timeline-format';
import { cn } from '@/lib/utils';

/** Status changes of an evaluation, oldest first, with who did them and why. */
export function Timeline({ entries }: { entries: TimelineEntry[] }) {
  return (
    <ol className="grid gap-0" data-testid="timeline">
      {entries.map((e, i) => {
        const d = describeEntry(e);
        const sendBack = e.kind === 'RETURN' || e.kind === 'REOPEN';
        return (
          <li key={i} className="relative border-l pb-4 pl-4 last:pb-0">
            <span
              className={cn(
                'absolute top-1.5 -left-1.5 size-3 rounded-full border-2 border-background',
                sendBack
                  ? 'bg-destructive'
                  : e.kind === 'APPROVE'
                    ? 'bg-primary'
                    : 'bg-muted-foreground',
              )}
            />
            <p className="text-sm font-medium">{d.title}</p>
            <p className="text-xs text-muted-foreground">
              {formatThaiDateTime(e.at)} · {e.actorName}
            </p>
            {d.detail && (
              <p className={cn('mt-1 text-sm whitespace-pre-line', sendBack && 'text-destructive')}>
                {d.detail}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
