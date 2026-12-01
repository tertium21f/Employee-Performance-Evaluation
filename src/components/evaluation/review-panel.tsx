'use client';

import { CheckCircle2, Lock, RotateCcw, Undo2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ReasonDialog } from '@/components/reason-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ApiError, apiFetch } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';
import type { ReviewDetail } from '@/modules/evaluations/review-read';
import { formatThaiDateTime } from '@/modules/evaluations/timeline-format';
import { EvaluationHeader, EvaluationView, formScores } from './evaluation-view';
import { RevisionViewer } from './revision-viewer';
import { Timeline } from './timeline';

type Dialog = 'approve' | 'return' | 'reopen' | null;

/** Read-only evaluation with its history, plus the review actions the viewer may take. */
export function ReviewPanel({
  detail: full,
  allowReview = true,
}: {
  detail: ReviewDetail;
  /** false on the history page: only Reopen is offered there. */
  allowReview?: boolean;
}) {
  const router = useRouter();
  const detail = allowReview ? full : { ...full, canReview: false };
  const { form } = detail;
  const [dialog, setDialog] = useState<Dialog>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const began = useRef(false);

  // U3: the assigned approver opening a submitted document starts the review (never from GET)
  useEffect(() => {
    if (began.current || !detail.canReview || form.status !== 'SUBMITTED') return;
    began.current = true;
    apiFetch(`/api/v1/evaluations/${form.id}/begin-review`, { method: 'POST' })
      .then(() => router.refresh())
      .catch(() => undefined);
  }, [detail.canReview, form.id, form.status, router]);

  const act = async (action: 'approve' | 'return' | 'reopen', reason?: string) => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/v1/evaluations/${form.id}/${action}`, {
        method: 'POST',
        json: { version: form.version, ...(reason !== undefined ? { reason } : {}) },
      });
      setDialog(null);
      toast.success(
        action === 'approve' ? 'อนุมัติแล้ว' : action === 'return' ? 'ส่งกลับแก้ไขแล้ว' : 'เปิดแก้ไขแล้ว',
      );
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) {
        setError(err.details?.reason?.[0] ?? err.message);
      } else {
        setDialog(null);
        toast.error(err instanceof ApiError ? err.message : th.errors.unexpected);
        if (err instanceof ApiError && err.status === 409) router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const reviewReady = detail.canReview && form.status === 'UNDER_REVIEW';
  const hasActions = detail.canReview || detail.canReopen;
  const lastSendBack = [...detail.timeline]
    .reverse()
    .find((t) => t.kind === 'RETURN' || t.kind === 'REOPEN');

  return (
    <div className={hasActions ? 'grid gap-4 pb-24' : 'grid gap-4'}>
      <EvaluationHeader form={form} />
      {form.status === 'APPROVED' && (
        <Alert>
          <Lock />
          <AlertDescription>
            อนุมัติแล้ว — ผลการประเมินถูกล็อก
            {detail.timeline.findLast((t) => t.kind === 'APPROVE') &&
              ` (${formatThaiDateTime(detail.timeline.findLast((t) => t.kind === 'APPROVE')!.at)})`}
          </AlertDescription>
        </Alert>
      )}
      {(form.status === 'RETURNED' || form.status === 'IN_PROGRESS') && lastSendBack?.reason && (
        <Alert variant="destructive">
          <Undo2 />
          <AlertDescription>ส่งกลับให้แก้ไข — เหตุผล: {lastSendBack.reason}</AlertDescription>
        </Alert>
      )}
      <Tabs defaultValue="result">
        <TabsList>
          <TabsTrigger value="result">ผลการประเมิน</TabsTrigger>
          <TabsTrigger value="history">ประวัติ ({detail.revisions.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="result" className="mt-4">
          <EvaluationView
            template={form.template}
            answers={form.answers}
            summary={form.summary}
            scores={formScores(form.scores)}
            requiredSummary={form.requiredSummary}
          />
        </TabsContent>
        <TabsContent value="history" className="mt-4 grid gap-6">
          <section className="grid gap-2">
            <h2 className="font-semibold">ไทม์ไลน์</h2>
            <Timeline entries={detail.timeline} />
          </section>
          <section className="grid gap-2">
            <h2 className="font-semibold">ฉบับที่บันทึกไว้</h2>
            <RevisionViewer
              evaluationId={form.id}
              revisions={detail.revisions}
              template={form.template}
              requiredSummary={form.requiredSummary}
            />
          </section>
        </TabsContent>
      </Tabs>

      {hasActions && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 backdrop-blur md:left-(--sidebar-width)">
          <div className="mx-auto flex max-w-3xl gap-2 px-4 py-3">
            {detail.canReview && (
              <>
                <Button
                  variant="outline"
                  className="min-h-11 flex-1"
                  disabled={!reviewReady || busy}
                  onClick={() => setDialog('return')}
                >
                  <Undo2 />
                  ส่งกลับแก้ไข
                </Button>
                <Button
                  className="min-h-11 flex-1"
                  disabled={!reviewReady || busy}
                  onClick={() => setDialog('approve')}
                >
                  <CheckCircle2 />
                  อนุมัติ
                </Button>
              </>
            )}
            {detail.canReopen && (
              <Button
                variant="outline"
                className="min-h-11 flex-1"
                disabled={busy}
                onClick={() => setDialog('reopen')}
              >
                <RotateCcw />
                เปิดแก้ไข (Reopen)
              </Button>
            )}
          </div>
        </div>
      )}

      <AlertDialog open={dialog === 'approve'} onOpenChange={(o) => !o && setDialog(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>อนุมัติผลการประเมิน?</AlertDialogTitle>
            <AlertDialogDescription>
              อนุมัติแล้วจะล็อกผลการประเมิน ผู้ประเมินจะแก้ไขไม่ได้อีก
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{th.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                void act('approve');
              }}
            >
              ยืนยันอนุมัติ
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <ReasonDialog
        key={`return-${dialog === 'return'}`}
        open={dialog === 'return'}
        title="ส่งกลับให้แก้ไข"
        description="ผู้ประเมินจะเห็นเหตุผลนี้และแก้ไขแล้วส่งใหม่ ผลที่ส่งมาครั้งนี้จะถูกเก็บไว้ในประวัติ"
        confirmLabel="ส่งกลับ"
        error={error}
        onConfirm={(reason) => act('return', reason)}
        onOpenChange={(o) => {
          setError(null);
          if (!o) setDialog(null);
        }}
      />
      <ReasonDialog
        key={`reopen-${dialog === 'reopen'}`}
        open={dialog === 'reopen'}
        title="เปิดแก้ไขผลที่อนุมัติแล้ว"
        description="ผลที่อนุมัติจะถูกเก็บไว้ในประวัติ แล้วส่งกลับให้ผู้ประเมินแก้ไขและส่งใหม่"
        confirmLabel="เปิดแก้ไข"
        error={error}
        onConfirm={(reason) => act('reopen', reason)}
        onOpenChange={(o) => {
          setError(null);
          if (!o) setDialog(null);
        }}
      />
    </div>
  );
}
