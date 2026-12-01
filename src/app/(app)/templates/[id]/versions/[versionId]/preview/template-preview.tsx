'use client';

import { ArrowLeft, Eraser, ListChecks } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { QuestionInput, type QuestionInputQuestion } from '@/components/evaluation/question-input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { VersionStatusBadge } from '@/components/version-status-badge';
import type { AnswerDraft } from '@/modules/questions/preview';
import type { PublishIssue } from '@/modules/templates/issues';
import { previewTemplate } from '@/modules/templates/preview';
import type { VersionDetail, VersionQuestion } from '@/modules/templates/versions';

const fmt = (v: string | null) => (v === null ? '—' : String(Number(v)));

const toInput = (q: VersionQuestion): QuestionInputQuestion => ({
  id: q.id,
  code: q.code,
  title: q.title,
  description: q.description,
  type: q.type,
  isRequired: q.isRequired,
  allowNa: q.allowNa,
  requireNaReason: q.requireNaReason,
  requireComment: q.requireComment,
  options: q.options.map((o) => ({
    id: o.id,
    valueLabel: o.valueLabel,
    description: o.description,
  })),
  numeric:
    q.type === 'NUMERIC' ? { min: q.config.min ?? '0', max: q.config.max ?? '0' } : undefined,
});

/** The whole form as an evaluator will see it, scored live by the real engine (nothing is saved). */
export function TemplatePreview({
  version: v,
  issues,
}: {
  version: VersionDetail;
  issues: PublishIssue[];
}) {
  const [answers, setAnswers] = useState<Record<string, AnswerDraft>>({});
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [checkAll, setCheckAll] = useState(false);
  const result = useMemo(() => previewTemplate(v, answers), [v, answers]);
  const issueOf = (questionId: string) =>
    checkAll || touched.has(questionId)
      ? result?.issues.find((i) => i.questionId === questionId)?.message
      : undefined;

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4 pb-28">
      <div className="grid gap-1">
        <Link
          href={`/templates/${v.templateId}/versions/${v.id}`}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"
        >
          <ArrowLeft className="size-4" /> กลับไปหน้าแบบประเมิน
        </Link>
        <p className="text-sm font-medium text-primary">ตัวอย่างแบบประเมิน (ไม่ถูกบันทึก)</p>
        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
          {v.name} <span className="text-muted-foreground">v{v.versionNo}</span>
          <VersionStatusBadge status={v.status} />
        </h1>
        {v.description && (
          <p className="text-sm whitespace-pre-line text-muted-foreground">{v.description}</p>
        )}
      </div>

      {issues.length > 0 && (
        <Alert variant="destructive">
          <AlertTitle>แบบประเมินยังไม่พร้อม: คิดคะแนนตัวอย่างไม่ได้จนกว่าจะแก้รายการต่อไปนี้</AlertTitle>
          <AlertDescription>
            <ul className="mt-1 list-disc pl-4">
              {issues.map((i, n) => (
                <li key={n}>{i.message}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
      {v.evaluatorInstructions && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">คำแนะนำสำหรับผู้ประเมิน</CardTitle>
          </CardHeader>
          <CardContent className="text-sm whitespace-pre-line">
            {v.evaluatorInstructions}
          </CardContent>
        </Card>
      )}

      {v.sections.map((s, si) => {
        const sr = result?.sections.find((x) => x.id === s.id);
        return (
          <Card key={s.id} data-testid="preview-section">
            <CardHeader>
              <CardTitle className="flex flex-wrap items-baseline justify-between gap-2">
                <span>
                  Section {si + 1}: {s.title}
                </span>
                <span className="text-sm font-normal text-muted-foreground">
                  {sr?.status === 'NOT_SCORED' ? 'ไม่คิดคะแนน' : `น้ำหนัก ${fmt(s.weight)}%`}
                </span>
              </CardTitle>
              {s.description && (
                <CardDescription className="whitespace-pre-line">{s.description}</CardDescription>
              )}
            </CardHeader>
            <CardContent className="grid gap-6">
              {sr?.status === 'ALL_NA' && (
                <p
                  className="rounded-md bg-destructive/10 p-2 text-sm text-destructive"
                  role="alert"
                >
                  {result?.issues.find((i) => i.sectionId === s.id)?.message}
                </p>
              )}
              {s.questions.map((q) => (
                <div key={q.id} className="grid gap-2 border-b pb-6 last:border-b-0 last:pb-0">
                  <QuestionInput
                    question={toInput(q)}
                    value={answers[q.id] ?? {}}
                    onChange={(a) => {
                      setAnswers((all) => ({ ...all, [q.id]: a }));
                      setTouched((t) => new Set(t).add(q.id));
                    }}
                    error={issueOf(q.id)}
                  />
                  {q.guidance && (
                    <p className="rounded-md bg-muted/60 p-2 text-xs whitespace-pre-line text-muted-foreground">
                      แนวทาง: {q.guidance}
                    </p>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        );
      })}

      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 backdrop-blur md:left-(--sidebar-width)">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
          <p
            className="text-lg font-semibold tabular-nums"
            aria-live="polite"
            data-testid="preview-total"
          >
            คะแนนรวม {result ? fmt(result.final) : '—'} / 100
          </p>
          <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
            {v.sections.map((s, i) => {
              const sr = result?.sections.find((x) => x.id === s.id);
              return sr?.status === 'NOT_SCORED' ? null : (
                <span key={s.id}>
                  S{i + 1}: {sr ? fmt(sr.score) : '—'}
                </span>
              );
            })}
          </p>
          <span className="ml-auto flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setCheckAll(true)}>
              <ListChecks />
              ตรวจคำตอบ
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setAnswers({});
                setTouched(new Set());
                setCheckAll(false);
              }}
            >
              <Eraser />
              ล้างคำตอบ
            </Button>
          </span>
        </div>
      </div>
    </div>
  );
}
