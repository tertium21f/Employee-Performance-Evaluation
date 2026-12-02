'use client';

import { ListChecks, Lock, Save, Undo2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { useUnsavedGuard } from '@/hooks/use-unsaved-guard';
import { ApiError, apiFetch } from '@/lib/api-client';
import { AutoSaver, type SaveState } from '@/lib/autosave';
import { th } from '@/lib/i18n/th';
import type { GradeItem } from '@/modules/grading';
import { sectionOf, toDraftBody, type DraftSummary } from '@/modules/evaluations/form-state';
import type { EvaluationForm as FormData } from '@/modules/evaluations/read';
import {
  answeredCount,
  scoreEvaluation,
  type EvaluationScoreResult,
} from '@/modules/evaluations/score';
import type { AnswerDraft } from '@/modules/questions/preview';
import { FormHeader, SaveStatus } from './form-header';
import { SectionBlock } from './section-block';
import { ConfirmSubmit, IssuesSheet, type ReviewIssue } from './submit-review';
import { SummaryBlock } from './summary-block';

const AUTO_SAVE_MS = 3000;
const SUMMARY_LABEL: Record<string, string> = {
  strengths: 'จุดแข็งของพนักงาน',
  improvements: 'จุดที่ควรปรับปรุง',
  developmentPlan: 'แนวทางพัฒนาพนักงาน',
};
const fmt = (v: string | null | undefined) =>
  v === null || v === undefined ? '—' : String(Number(v));

type Payload = { answers: Record<string, AnswerDraft>; summary: DraftSummary };

export function EvaluationForm({
  form,
  precision,
  gradeItems,
}: {
  form: FormData;
  precision: number;
  gradeItems: GradeItem[] | null;
}) {
  const router = useRouter();
  const editable = form.editable;
  const [answers, setAnswers] = useState<Record<string, AnswerDraft>>(form.answers);
  const [summary, setSummary] = useState<DraftSummary>(form.summary);
  const [saveState, setSaveState] = useState<SaveState>({ kind: 'idle' });
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const [summaryErrors, setSummaryErrors] = useState<Record<string, string[]>>({});
  const [issues, setIssues] = useState<ReviewIssue[] | null>(null);
  const [confirm, setConfirm] = useState<EvaluationScoreResult | null>(null);
  const [busy, setBusy] = useState(false);
  const version = useRef(form.version);
  const status = useRef(form.status);
  const saver = useRef<AutoSaver<Payload> | null>(null);
  const lastSection = useRef<string | null>(null);
  const conflicted = useRef(false);

  const save = async (p: Payload) => {
    const res = await apiFetch<{ data: { version: number; status: FormData['status'] } }>(
      `/api/v1/evaluations/${form.id}/draft`,
      {
        method: 'PUT',
        json: toDraftBody(p.answers, p.summary, version.current),
      },
    );
    version.current = res.data.version;
    status.current = res.data.status;
  };
  useEffect(() => {
    if (!editable) return;
    const s = new AutoSaver<Payload>({
      delayMs: AUTO_SAVE_MS,
      save,
      onState: (st) => {
        if (st.kind === 'conflict') conflicted.current = true;
        setSaveState(st);
      },
      isConflict: (e) =>
        e instanceof ApiError && (e.code === 'VERSION_CONFLICT' || e.status === 409),
    });
    saver.current = s;
    return () => s.dispose();
    // the saver lives for the page; `save` reads refs only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editable]);
  useUnsavedGuard(editable && ['dirty', 'saving', 'error'].includes(saveState.kind));

  const template = form.template;
  const progress = useMemo(() => answeredCount(template, answers), [template, answers]);
  const live = useMemo(
    () => scoreEvaluation(template, answers, { precision, gradeItems }),
    [template, answers, precision, gradeItems],
  );
  const questionTitle = useMemo(
    () =>
      new Map(
        template.sections.flatMap((s) => s.questions.map((q) => [q.id, `${q.code} ${q.title}`])),
      ),
    [template],
  );
  const sectionTitle = useMemo(
    () => new Map(template.sections.map((s) => [s.id, s.title])),
    [template],
  );

  const latest = useRef<Payload>({ answers: form.answers, summary: form.summary });
  const changed = (next: Payload) => {
    latest.current = next;
    saver.current?.change(next);
  };
  /** Everything typed must be on the server before preview or submit (final review I3). */
  const saveAll = async (): Promise<boolean> => {
    const s = saver.current!;
    // a first save turns PENDING/RETURNED into IN_PROGRESS; route it through the saver (one request at a time)
    if ((status.current === 'PENDING' || status.current === 'RETURNED') && !s.hasUnsaved())
      s.change(latest.current);
    const ok = await s.flush();
    if (!ok && !conflicted.current) toast.error('ยังบันทึกไม่สำเร็จ — ตรวจการเชื่อมต่อแล้วลองอีกครั้ง');
    return ok && !conflicted.current;
  };
  const setAnswer = (questionId: string, a: AnswerDraft) => {
    const next = { ...answers, [questionId]: a };
    setAnswers(next);
    changed({ answers: next, summary });
  };
  const setSummaryValue = (v: DraftSummary) => {
    setSummary(v);
    setSummaryErrors({});
    changed({ answers, summary: v });
  };
  // save right away when the evaluator moves on to another section (Design: Auto Save)
  const onFocusCapture = (e: React.FocusEvent) => {
    const section =
      (e.target as HTMLElement).closest<HTMLElement>('[data-section]')?.dataset.section ?? null;
    if (section && lastSection.current && section !== lastSection.current)
      void saver.current?.flush();
    if (section) lastSection.current = section;
  };
  const errorOf = (questionId: string) =>
    showAll || touched.has(questionId)
      ? live.issues.find((i) => i.questionId === questionId)?.message
      : undefined;

  const toReviewIssues = (
    score: { issues: EvaluationScoreResult['issues'] },
    summaryIssues: Record<string, string[]>,
  ): ReviewIssue[] => [
    ...score.issues.map((i) =>
      i.questionId
        ? {
            target: `q-${i.questionId}`,
            label: questionTitle.get(i.questionId) ?? '',
            message: i.message,
          }
        : {
            target: `section-${i.sectionId}`,
            label: sectionTitle.get(i.sectionId ?? '') ?? '',
            message: i.message,
          },
    ),
    ...Object.entries(summaryIssues).map(([k, v]) => ({
      target: `summary-${k}`,
      label: SUMMARY_LABEL[k] ?? k,
      message: v[0]!,
    })),
  ];

  const review = async () => {
    setBusy(true);
    try {
      if (!(await saveAll())) return;
      const { data } = await apiFetch<{
        data: EvaluationScoreResult & { summaryIssues: Record<string, string[]> };
      }>(`/api/v1/evaluations/${form.id}/preview-score`, { method: 'POST' });
      const blocking = toReviewIssues(data, data.summaryIssues);
      setShowAll(true);
      setSummaryErrors(data.summaryIssues);
      if (blocking.length > 0) setIssues(blocking);
      else setConfirm(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setSaveState({ kind: 'conflict' });
      else toast.error(err instanceof ApiError ? err.message : th.errors.unexpected);
    } finally {
      setBusy(false);
    }
  };
  const submit = async () => {
    setBusy(true);
    try {
      if (!(await saveAll())) {
        setConfirm(null);
        return;
      }
      await apiFetch(`/api/v1/evaluations/${form.id}/submit`, {
        method: 'POST',
        json: { version: version.current },
      });
      saver.current?.dispose();
      setConfirm(null);
      setSaveState({ kind: 'idle' });
      toast.success('ส่งแบบประเมินแล้ว');
      router.push('/my-evaluations');
      router.refresh();
    } catch (err) {
      setConfirm(null);
      if (err instanceof ApiError && err.code === 'VALIDATION') {
        const d = (err.details ?? {}) as unknown as {
          issues?: EvaluationScoreResult['issues'];
        } & Record<string, string[]>;
        const { issues: list = [], ...rest } = d;
        setIssues(toReviewIssues({ issues: list }, rest as Record<string, string[]>));
      } else if (err instanceof ApiError && err.status === 409) setSaveState({ kind: 'conflict' });
      else toast.error(err instanceof ApiError ? err.message : th.errors.unexpected);
    } finally {
      setBusy(false);
    }
  };

  const showScores = form.scoreVisible;
  const incomplete = new Set(
    live.issues
      .map((i) => i.sectionId ?? (i.questionId ? sectionOf(template, i.questionId) : null))
      .filter((x): x is string => !!x),
  );
  const stored = form.scores;
  const sectionScore = (sectionId: string) =>
    !showScores
      ? undefined
      : editable
        ? // a partly answered section would show a misleading score
          incomplete.has(sectionId)
          ? null
          : (live.sections.find((s) => s.sectionId === sectionId)?.rawScore ?? null)
        : stored
          ? (stored.sections.find((s) => s.sectionId === sectionId)?.rawScore ?? null)
          : undefined;
  const totals = showScores && (editable || stored) && (
    <div className="grid gap-1 rounded-md bg-muted/60 p-3 text-sm" data-testid="score-total">
      <p className="text-base font-semibold">
        คะแนนรวม {fmt(editable ? (live.ok ? live.final : null) : stored?.final)} / 100
        {(editable ? live.ok && live.grade : stored?.gradeCode) && (
          <span className="ml-2">
            เกรด{' '}
            {editable
              ? `${live.grade?.code} (${live.grade?.label})`
              : `${stored?.gradeCode} (${stored?.gradeLabel})`}
          </span>
        )}
      </p>
      {editable && (
        <p className="text-xs text-muted-foreground">คะแนนตัวอย่าง — ระบบคำนวณจริงอีกครั้งตอนส่ง</p>
      )}
    </div>
  );

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4 pb-28" onFocusCapture={onFocusCapture}>
      <FormHeader
        form={form}
        answered={progress.answered}
        total={progress.total}
        status={
          editable ? (
            <SaveStatus
              state={saveState}
              lastSavedAt={form.lastSavedAt}
              onRetry={() => void saver.current?.flush()}
            />
          ) : null
        }
      />
      {form.returnReason && (
        <Alert variant="destructive" data-testid="return-reason">
          <Undo2 />
          <AlertDescription>ถูกส่งกลับให้แก้ไข — เหตุผล: {form.returnReason}</AlertDescription>
        </Alert>
      )}
      {!editable && (
        <Alert>
          <Lock />
          <AlertDescription>{form.readOnlyReason}</AlertDescription>
        </Alert>
      )}
      {template.evaluatorInstructions && (
        <details className="rounded-lg border p-3 text-sm" open={form.status === 'PENDING'}>
          <summary className="cursor-pointer font-medium">คำแนะนำสำหรับผู้ประเมิน</summary>
          <p className="mt-2 whitespace-pre-line text-muted-foreground">
            {template.evaluatorInstructions}
          </p>
        </details>
      )}
      {template.sections.map((s, i) => (
        <SectionBlock
          key={s.id}
          section={s}
          index={i}
          answers={answers}
          errorOf={errorOf}
          sectionError={
            showAll
              ? live.issues.find((x) => x.sectionId === s.id && !x.questionId)?.message
              : undefined
          }
          score={sectionScore(s.id)}
          disabled={!editable}
          onChange={setAnswer}
          onTouch={(id) => setTouched((t) => (t.has(id) ? t : new Set(t).add(id)))}
        />
      ))}
      <SummaryBlock
        value={summary}
        required={form.requiredSummary}
        errors={summaryErrors}
        disabled={!editable}
        onChange={setSummaryValue}
        scores={totals || undefined}
      />

      {editable && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 backdrop-blur md:left-(--sidebar-width)">
          <div className="mx-auto flex max-w-3xl gap-2 px-4 py-3">
            <Button
              variant="outline"
              className="min-h-11 flex-1"
              disabled={busy}
              onClick={() => void saver.current?.flush()}
            >
              <Save />
              บันทึก Draft
            </Button>
            <Button
              className="min-h-11 flex-1"
              disabled={busy || saveState.kind === 'conflict'}
              onClick={() => void review()}
            >
              <ListChecks />
              ตรวจสอบ & ส่ง
            </Button>
          </div>
        </div>
      )}

      <IssuesSheet
        issues={issues ?? []}
        open={!!issues}
        onOpenChange={(o) => !o && setIssues(null)}
      />
      <ConfirmSubmit
        open={!!confirm}
        busy={busy}
        onOpenChange={(o) => !o && setConfirm(null)}
        onConfirm={() => void submit()}
        summary={
          confirm && (
            <>
              <p>
                ตอบแล้ว {progress.answered}/{progress.total} ข้อ
              </p>
              {showScores && confirm.final !== null && (
                <p className="font-medium">
                  คะแนนรวม {fmt(confirm.final)} / 100
                  {confirm.grade && ` · เกรด ${confirm.grade.code} (${confirm.grade.label})`}
                </p>
              )}
            </>
          )
        }
      />
      <AlertDialog open={saveState.kind === 'conflict'}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>มีการแก้ไขจากที่อื่น</AlertDialogTitle>
            <AlertDialogDescription>
              แบบประเมินนี้ถูกบันทึกจากหน้าต่างหรืออุปกรณ์อื่นหลังจากที่คุณเปิดหน้านี้ กรุณาโหลดข้อมูลล่าสุดก่อนแก้ไขต่อ
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction
              onClick={() => {
                saver.current?.dispose();
                window.location.reload();
              }}
            >
              โหลดข้อมูลล่าสุด
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
