'use client';

import { History, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { ApiError, apiFetch } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';
import type { EvaluationForm } from '@/modules/evaluations/read';
import type { RevisionDetail, RevisionItem } from '@/modules/evaluations/review-read';
import { REVISION_TRIGGER_LABEL, formatThaiDateTime } from '@/modules/evaluations/timeline-format';
import { EvaluationView } from './evaluation-view';

/** Lists the kept rounds of an evaluation and opens one read-only. */
export function RevisionViewer({
  evaluationId,
  revisions,
  template,
  requiredSummary,
}: {
  evaluationId: string;
  revisions: RevisionItem[];
  template: EvaluationForm['template'];
  requiredSummary: EvaluationForm['requiredSummary'];
}) {
  const [loading, setLoading] = useState<number | null>(null);
  const [open, setOpen] = useState<RevisionDetail | null>(null);
  const show = async (n: number) => {
    setLoading(n);
    try {
      const { data } = await apiFetch<{ data: RevisionDetail }>(
        `/api/v1/evaluations/${evaluationId}/revisions/${n}`,
      );
      setOpen(data);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : th.errors.unexpected);
    } finally {
      setLoading(null);
    }
  };
  if (revisions.length === 0)
    return <p className="text-sm text-muted-foreground">ยังไม่มีฉบับที่บันทึกไว้</p>;
  return (
    <>
      <ul className="grid gap-2" data-testid="revisions">
        {revisions.map((r) => (
          <li
            key={r.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2 text-sm"
          >
            <span>
              <span className="font-medium">ฉบับที่ {r.revisionNo}</span> ·{' '}
              {REVISION_TRIGGER_LABEL[r.trigger]}
              <span className="block text-xs text-muted-foreground">
                {formatThaiDateTime(r.createdAt)} · {r.createdByName}
              </span>
            </span>
            <Button
              size="sm"
              variant="outline"
              className="min-h-11 md:min-h-8"
              disabled={loading !== null}
              onClick={() => void show(r.revisionNo)}
              aria-label={`ดูฉบับที่ ${r.revisionNo}`}
            >
              {loading === r.revisionNo ? <Loader2 className="animate-spin" /> : <History />}
              ดู
            </Button>
          </li>
        ))}
      </ul>
      <Sheet open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          {open && (
            <>
              <SheetHeader>
                <SheetTitle>
                  ฉบับที่ {open.revisionNo} — {REVISION_TRIGGER_LABEL[open.trigger]}
                </SheetTitle>
                <SheetDescription>
                  {formatThaiDateTime(open.createdAt)} · {open.createdByName}
                </SheetDescription>
              </SheetHeader>
              <div className="px-4 pb-6">
                <EvaluationView
                  template={template}
                  answers={open.answers}
                  summary={open.summary}
                  scores={open.scores}
                  requiredSummary={requiredSummary}
                />
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
