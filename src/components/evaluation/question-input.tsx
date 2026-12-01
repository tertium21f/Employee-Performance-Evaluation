'use client';

import { useId } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import type { AnswerDraft } from '@/modules/questions/preview';

export interface QuestionInputQuestion {
  id: string;
  code: string;
  title: string;
  description: string | null;
  type: 'RATING' | 'NUMERIC' | 'YES_NO' | 'SINGLE_CHOICE' | 'TEXT';
  isRequired: boolean;
  allowNa: boolean;
  requireNaReason: boolean;
  requireComment: boolean;
  options: { id: string; valueLabel: string; description: string | null }[];
  numeric?: { min: string; max: string };
}

/**
 * How an evaluator answers one question (used by the question preview and the evaluation form).
 * It never shows scores — callers decide whether scores are visible (Requirements §4.10).
 */
export function QuestionInput({
  question: q,
  value,
  onChange,
  disabled,
  error,
}: {
  question: QuestionInputQuestion;
  value: AnswerDraft;
  onChange: (v: AnswerDraft) => void;
  disabled?: boolean;
  error?: string | null;
}) {
  const uid = useId();
  const na = !!value.isNa;
  const set = (patch: Partial<AnswerDraft>) => onChange({ ...value, ...patch });
  const selected = q.options.find((o) => o.id === value.optionId);

  return (
    <fieldset
      className="grid gap-3"
      disabled={disabled}
      aria-describedby={error ? `${uid}-error` : undefined}
    >
      <legend className="sr-only">{q.title}</legend>
      <div>
        <p className="font-medium">
          {q.title}
          {q.isRequired && (
            <span className="text-destructive" aria-label="จำเป็น">
              {' '}
              *
            </span>
          )}
        </p>
        {q.description && (
          <p className="mt-1 text-sm whitespace-pre-line text-muted-foreground">{q.description}</p>
        )}
      </div>

      {!na && q.type === 'RATING' && (
        <div className="grid gap-2">
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={q.title}>
            {q.options.map((o) => {
              const active = o.id === value.optionId;
              return (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  title={o.description ?? undefined}
                  onClick={() => set({ optionId: o.id })}
                  className={cn(
                    'min-h-11 min-w-11 rounded-md border px-3 text-sm font-medium transition-colors',
                    active
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'bg-background hover:bg-muted',
                  )}
                >
                  {o.valueLabel}
                </button>
              );
            })}
          </div>
          <p className="min-h-5 text-sm text-muted-foreground" aria-live="polite">
            {selected ? `${selected.valueLabel} = ${selected.description ?? ''}` : 'เลือกระดับ'}
          </p>
        </div>
      )}

      {!na && q.type === 'SINGLE_CHOICE' && (
        <RadioGroup
          value={value.optionId ?? ''}
          onValueChange={(optionId) => set({ optionId })}
          aria-label={q.title}
        >
          {q.options.map((o) => (
            <div key={o.id} className="flex items-start gap-2">
              <RadioGroupItem value={o.id} id={`${uid}-${o.id}`} className="mt-0.5" />
              <Label htmlFor={`${uid}-${o.id}`} className="grid gap-0.5 font-normal">
                <span>{o.valueLabel}</span>
                {o.description && (
                  <span className="text-xs text-muted-foreground">{o.description}</span>
                )}
              </Label>
            </div>
          ))}
        </RadioGroup>
      )}

      {!na && q.type === 'NUMERIC' && (
        <div className="grid max-w-xs gap-1">
          <Input
            inputMode="decimal"
            aria-label={q.title}
            value={value.numericValue ?? ''}
            onChange={(e) => set({ numericValue: e.target.value })}
            aria-invalid={!!error}
          />
          {q.numeric && (
            <p className="text-xs text-muted-foreground">
              ช่วงที่กรอกได้ {q.numeric.min} – {q.numeric.max}
            </p>
          )}
        </div>
      )}

      {!na && q.type === 'YES_NO' && (
        <div className="flex gap-2" role="radiogroup" aria-label={q.title}>
          {[
            { v: true, label: 'ใช่' },
            { v: false, label: 'ไม่ใช่' },
          ].map(({ v, label }) => (
            <button
              key={label}
              type="button"
              role="radio"
              aria-checked={value.booleanValue === v}
              onClick={() => set({ booleanValue: v })}
              className={cn(
                'min-h-11 min-w-20 rounded-md border px-4 text-sm font-medium',
                value.booleanValue === v
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'hover:bg-muted',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {!na && q.type === 'TEXT' && (
        <Textarea
          aria-label={q.title}
          value={value.textValue ?? ''}
          onChange={(e) => set({ textValue: e.target.value })}
          rows={4}
        />
      )}

      {q.allowNa && (
        <div className="grid gap-2">
          <div className="flex items-center gap-2">
            <Switch id={`${uid}-na`} checked={na} onCheckedChange={(isNa) => set({ isNa })} />
            <Label htmlFor={`${uid}-na`} className="font-normal">
              ไม่สามารถประเมินได้ (N/A)
            </Label>
          </div>
          {na && (
            <Input
              aria-label="เหตุผลที่เลือก N/A"
              placeholder={q.requireNaReason ? 'ระบุเหตุผล (จำเป็น)' : 'ระบุเหตุผล (ไม่บังคับ)'}
              value={value.naReason ?? ''}
              onChange={(e) => set({ naReason: e.target.value })}
            />
          )}
        </div>
      )}

      {q.type !== 'TEXT' && !na && (
        <div className="grid gap-1">
          <Label htmlFor={`${uid}-comment`} className="text-sm font-normal text-muted-foreground">
            ความคิดเห็น{q.requireComment ? ' (จำเป็น)' : ' (ไม่บังคับ)'}
          </Label>
          <Textarea
            id={`${uid}-comment`}
            rows={2}
            value={value.comment ?? ''}
            onChange={(e) => set({ comment: e.target.value })}
          />
        </div>
      )}

      {error && (
        <p id={`${uid}-error`} className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}
