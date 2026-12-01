'use client';

import { useMemo, useState } from 'react';
import { QuestionInput } from '@/components/evaluation/question-input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { toScoringQuestion } from '@/modules/questions/mapping';
import { issueText, previewAnswer, type AnswerDraft } from '@/modules/questions/preview';
import type { DefinitionState } from './definition-editor';

const fmt = (v: string | null) => (v === null ? '—' : String(Number(v)));

export function QuestionPreview({
  title,
  description,
  definition,
  flags,
}: {
  title: string;
  description: string;
  definition: DefinitionState;
  flags: {
    isRequired: boolean;
    allowNa: boolean;
    requireNaReason: boolean;
    requireComment: boolean;
    unansweredPolicy: 'EXCLUDE' | 'ZERO';
  };
}) {
  const [answer, setAnswer] = useState<AnswerDraft>({});
  const options = definition.options.map((o) => ({
    id: o.key,
    valueLabel: o.valueLabel || '—',
    description: o.description || null,
  }));
  const scoring = useMemo(() => {
    try {
      return toScoringQuestion({
        id: 'preview',
        type: definition.type,
        config:
          definition.type === 'NUMERIC'
            ? definition.numeric
            : definition.type === 'YES_NO'
              ? definition.yesNo
              : {},
        options: definition.options.map((o) => ({
          id: o.key,
          score: o.score,
        })),
        ...flags,
      });
    } catch {
      return null;
    }
  }, [definition, flags]);
  const result = scoring ? previewAnswer(scoring, answer) : null;
  const error = result?.issues.length ? issueText(result.issues[0]!) : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>ตัวอย่างที่ผู้ประเมินจะเห็น</CardTitle>
        <CardDescription>ลองตอบเพื่อตรวจสอบการคิดคะแนน (ไม่ถูกบันทึก)</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <QuestionInput
          question={{
            id: 'preview',
            code: '',
            title: title || 'หัวข้อคำถาม',
            description: description || null,
            type: definition.type,
            options,
            numeric: definition.type === 'NUMERIC' ? definition.numeric : undefined,
            isRequired: flags.isRequired,
            allowNa: flags.allowNa,
            requireNaReason: flags.requireNaReason,
            requireComment: flags.requireComment,
          }}
          value={answer}
          onChange={setAnswer}
          error={error}
        />
        <div
          className="rounded-md bg-muted/60 p-3 text-sm"
          aria-live="polite"
          data-testid="preview-score"
        >
          {definition.type === 'TEXT' ? (
            'คำถามนี้ไม่นำมาคำนวณคะแนน'
          ) : result?.status === 'COUNTED' || result?.status === 'UNANSWERED_ZERO' ? (
            <>
              คะแนนที่ได้ <strong>{fmt(result.actual)}</strong> / เต็ม{' '}
              <strong>{fmt(result.max)}</strong> (คิดเป็น {fmt(result.normalized)}%)
            </>
          ) : result?.status === 'NA' ? (
            'N/A — ไม่นำมาคิดคะแนน และน้ำหนักจะถูกเกลี่ยให้ข้ออื่นใน Section'
          ) : !result ? (
            'กรอกคะแนนของคำถามให้ครบและถูกต้องเพื่อดูตัวอย่างการคิดคะแนน'
          ) : (
            'ยังไม่มีคะแนน'
          )}
        </div>
      </CardContent>
    </Card>
  );
}
