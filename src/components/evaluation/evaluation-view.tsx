'use client';

import { SectionBlock } from '@/app/(app)/my-evaluations/[id]/section-block';
import { SummaryBlock } from '@/app/(app)/my-evaluations/[id]/summary-block';
import { EmployeeAvatar } from '@/components/employee-avatar';
import { Badge } from '@/components/ui/badge';
import type { EvaluationForm, EvaluationSummary } from '@/modules/evaluations/read';
import { formatThaiDateTime } from '@/modules/evaluations/timeline-format';
import { EVALUATION_STATUS_LABEL } from '@/modules/periods/labels';
import type { AnswerDraft } from '@/modules/questions/preview';
import type { VersionDetail } from '@/modules/templates/versions';

export interface ViewScores {
  final: string | null;
  grade: { code: string; label: string } | null;
  sections: { sectionId: string; rawScore: string | null }[];
}

export const formScores = (s: EvaluationForm['scores']): ViewScores | null =>
  s && {
    final: s.final,
    grade: s.gradeCode ? { code: s.gradeCode, label: s.gradeLabel ?? '' } : null,
    sections: s.sections,
  };

const fmt = (v: string | null | undefined) => (v == null ? '—' : Number(v).toFixed(2));
const noop = () => {};

/** Read-only rendering of an evaluation (current document or a revision snapshot). */
export function EvaluationView({
  template,
  answers,
  summary,
  scores,
  requiredSummary,
}: {
  template: VersionDetail;
  answers: Record<string, AnswerDraft>;
  summary: EvaluationSummary;
  scores: ViewScores | null;
  requiredSummary: EvaluationForm['requiredSummary'];
}) {
  const sectionScore = (id: string) =>
    scores ? (scores.sections.find((s) => s.sectionId === id)?.rawScore ?? null) : undefined;
  return (
    <div className="grid gap-4">
      {template.sections.map((s, i) => (
        <SectionBlock
          key={s.id}
          section={s}
          index={i}
          answers={answers}
          errorOf={() => undefined}
          score={sectionScore(s.id)}
          disabled
          onChange={noop}
          onTouch={noop}
        />
      ))}
      <SummaryBlock
        value={summary}
        required={requiredSummary}
        errors={{}}
        disabled
        onChange={noop}
        scores={
          scores && (
            <div className="rounded-lg bg-muted/60 p-3" data-testid="score-total">
              <p className="text-lg font-semibold">คะแนนรวม {fmt(scores.final)} / 100</p>
              {scores.grade && (
                <p className="text-sm">
                  เกรด {scores.grade.code} ({scores.grade.label})
                </p>
              )}
            </div>
          )
        }
      />
    </div>
  );
}

/** Snapshot facts of the document: who, when, which template, and where it stands. */
export function EvaluationHeader({ form }: { form: EvaluationForm }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border p-3">
      <EmployeeAvatar
        evaluationId={form.id}
        name={form.employee.name}
        hasPhoto={form.employee.hasPhoto}
      />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold">
          {form.employee.name}{' '}
          <span className="font-mono font-normal text-muted-foreground">
            ({form.employee.code})
          </span>
        </p>
        <p className="text-xs text-muted-foreground">
          {form.employee.positionName} · {form.employee.departmentName}
        </p>
        <p className="text-xs text-muted-foreground">
          {form.period.name} · {form.template.name} v{form.template.versionNo}
        </p>
        <p className="text-xs text-muted-foreground">
          ผู้ประเมิน: {form.evaluatorName}
          {form.approverName && ` · ผู้อนุมัติ: ${form.approverName}`}
          {form.submittedAt && ` · ส่งเมื่อ ${formatThaiDateTime(form.submittedAt)}`}
        </p>
      </div>
      <Badge variant="secondary" data-testid="evaluation-status">
        {EVALUATION_STATUS_LABEL[form.status]}
      </Badge>
    </div>
  );
}
