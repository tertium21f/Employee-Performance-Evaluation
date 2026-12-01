'use client';

import { QuestionInput } from '@/components/evaluation/question-input';
import { toQuestionInput } from '@/components/evaluation/to-question-input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { AnswerDraft } from '@/modules/questions/preview';
import type { VersionDetail } from '@/modules/templates/versions';

type Section = VersionDetail['sections'][number];

export function SectionBlock({
  section: s,
  index,
  answers,
  errorOf,
  sectionError,
  score,
  disabled,
  onChange,
  onTouch,
}: {
  section: Section;
  index: number;
  answers: Record<string, AnswerDraft>;
  errorOf: (questionId: string) => string | undefined;
  sectionError?: string;
  score?: string | null;
  disabled: boolean;
  onChange: (questionId: string, a: AnswerDraft) => void;
  onTouch: (questionId: string) => void;
}) {
  const scored = s.questions.some((q) => q.type !== 'TEXT');
  return (
    <Card data-section={s.id} id={`section-${s.id}`}>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-baseline justify-between gap-2">
          <span>
            {index + 1}. {s.title}
            {scored && (
              <span className="font-normal text-muted-foreground"> ({Number(s.weight)}%)</span>
            )}
          </span>
          {score !== undefined && scored && (
            <span className="text-sm font-normal text-muted-foreground" data-testid="section-score">
              คะแนน {score === null ? '—' : Number(score).toFixed(2)}
            </span>
          )}
        </CardTitle>
        {s.description && (
          <CardDescription className="whitespace-pre-line">{s.description}</CardDescription>
        )}
      </CardHeader>
      <CardContent className="grid gap-6">
        {sectionError && (
          <p className="rounded-md bg-destructive/10 p-2 text-sm text-destructive" role="alert">
            {sectionError}
          </p>
        )}
        {s.questions.map((q) => (
          <div
            key={q.id}
            id={`q-${q.id}`}
            data-section={s.id}
            className="grid scroll-mt-48 gap-2 border-b pb-6 last:border-b-0 last:pb-0"
            onBlur={() => onTouch(q.id)}
          >
            <QuestionInput
              question={toQuestionInput(q)}
              value={answers[q.id] ?? {}}
              disabled={disabled}
              error={errorOf(q.id)}
              onChange={(a) => onChange(q.id, a)}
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
}
