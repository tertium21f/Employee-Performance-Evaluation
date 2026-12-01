'use client';

import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { QuestionTypeValue } from '@/modules/questions/definition';

export interface EditableOption {
  key: string;
  valueLabel: string;
  description: string;
  score: string;
}
export interface DefinitionState {
  type: QuestionTypeValue;
  options: EditableOption[];
  numeric: { min: string; max: string };
  yesNo: { yesScore: string; noScore: string };
}

let seq = 0;
export const newKey = () => `opt-${++seq}`;

export function defaultsFor(
  type: QuestionTypeValue,
  defaultScale: { level: number; description: string; score: string }[],
): Omit<DefinitionState, 'type'> {
  const options =
    type === 'RATING'
      ? defaultScale.map((s) => ({
          key: newKey(),
          valueLabel: String(s.level),
          description: s.description,
          score: s.score,
        }))
      : type === 'SINGLE_CHOICE'
        ? [
            { key: newKey(), valueLabel: 'ตัวเลือก 1', description: '', score: '0' },
            { key: newKey(), valueLabel: 'ตัวเลือก 2', description: '', score: '100' },
          ]
        : [];
  return { options, numeric: { min: '0', max: '10' }, yesNo: { yesScore: '100', noScore: '0' } };
}

/** Request body fragment for the chosen type (other types' fields are never sent). */
export function definitionBody(d: DefinitionState) {
  if (d.type === 'RATING' || d.type === 'SINGLE_CHOICE') {
    return {
      type: d.type,
      options: d.options.map((o) => ({
        valueLabel: o.valueLabel,
        description: o.description || null,
        score: o.score,
      })),
      config: {},
    };
  }
  if (d.type === 'NUMERIC') return { type: d.type, options: [], config: d.numeric };
  if (d.type === 'YES_NO') return { type: d.type, options: [], config: d.yesNo };
  return { type: d.type, options: [], config: {} };
}

export function DefinitionEditor({
  value,
  onChange,
  disabled,
  errors,
  onResetScale,
}: {
  value: DefinitionState;
  onChange: (v: DefinitionState) => void;
  disabled?: boolean;
  errors: Record<string, string[]>;
  onResetScale: () => void;
}) {
  const setOption = (i: number, patch: Partial<EditableOption>) =>
    onChange({
      ...value,
      options: value.options.map((o, j) => (j === i ? { ...o, ...patch } : o)),
    });
  const move = (i: number, d: number) => {
    const opts = [...value.options];
    const t = i + d;
    if (t < 0 || t >= opts.length) return;
    [opts[i], opts[t]] = [opts[t]!, opts[i]!];
    onChange({ ...value, options: opts });
  };
  const err = (k: string) => errors[k]?.[0];

  if (value.type === 'RATING' || value.type === 'SINGLE_CHOICE') {
    const isRating = value.type === 'RATING';
    return (
      <div className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">{isRating ? 'ระดับคะแนน' : 'ตัวเลือก'}</p>
          {isRating && !disabled && (
            <Button type="button" variant="outline" size="sm" onClick={onResetScale}>
              <RotateCcw />
              ใช้ค่าเริ่มต้น
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {isRating
            ? 'คะแนนจริงของแต่ละระดับใช้คำนวณผลประเมิน (ไม่ใช้เลขระดับโดยตรง)'
            : 'กำหนดคะแนนของแต่ละตัวเลือก'}
        </p>
        <div className="grid gap-2">
          <div className="hidden grid-cols-[6rem_1fr_6rem_6.5rem] gap-2 text-xs text-muted-foreground sm:grid">
            <span>{isRating ? 'ระดับ' : 'ตัวเลือก'}</span>
            <span>คำอธิบาย</span>
            <span>คะแนน</span>
            <span />
          </div>
          {value.options.map((o, i) => (
            <div
              key={o.key}
              className="grid gap-2 rounded-md border p-2 sm:grid-cols-[6rem_1fr_6rem_6.5rem] sm:border-0 sm:p-0"
            >
              <div>
                <Input
                  aria-label={`${isRating ? 'ระดับ' : 'ตัวเลือก'}ที่ ${i + 1}`}
                  value={o.valueLabel}
                  disabled={disabled}
                  onChange={(e) => setOption(i, { valueLabel: e.target.value })}
                  aria-invalid={!!err(`options.${i}.valueLabel`)}
                />
                {err(`options.${i}.valueLabel`) && (
                  <p className="text-xs text-destructive">{err(`options.${i}.valueLabel`)}</p>
                )}
              </div>
              <Input
                aria-label={`คำอธิบายที่ ${i + 1}`}
                value={o.description}
                disabled={disabled}
                onChange={(e) => setOption(i, { description: e.target.value })}
              />
              <div>
                <Input
                  aria-label={`คะแนนที่ ${i + 1}`}
                  inputMode="decimal"
                  value={o.score}
                  disabled={disabled}
                  onChange={(e) => setOption(i, { score: e.target.value })}
                  aria-invalid={!!err(`options.${i}.score`)}
                />
                {err(`options.${i}.score`) && (
                  <p className="text-xs text-destructive">{err(`options.${i}.score`)}</p>
                )}
              </div>
              {!disabled && (
                <div className="flex">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`เลื่อนขึ้น ${i + 1}`}
                    onClick={() => move(i, -1)}
                    disabled={i === 0}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`เลื่อนลง ${i + 1}`}
                    onClick={() => move(i, 1)}
                    disabled={i === value.options.length - 1}
                  >
                    <ArrowDown />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`ลบ ${i + 1}`}
                    disabled={value.options.length <= 2}
                    onClick={() =>
                      onChange({ ...value, options: value.options.filter((_, j) => j !== i) })
                    }
                  >
                    <Trash2 />
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
        {err('options') && <p className="text-sm text-destructive">{err('options')}</p>}
        {!disabled && value.options.length < 20 && (
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                onChange({
                  ...value,
                  options: [
                    ...value.options,
                    {
                      key: newKey(),
                      valueLabel: String(value.options.length + 1),
                      description: '',
                      score: '',
                    },
                  ],
                })
              }
            >
              <Plus />
              {isRating ? 'เพิ่มระดับ' : 'เพิ่มตัวเลือก'}
            </Button>
          </div>
        )}
      </div>
    );
  }

  if (value.type === 'NUMERIC') {
    return (
      <div className="grid max-w-md grid-cols-2 gap-3">
        {(['min', 'max'] as const).map((k) => (
          <div key={k} className="grid gap-1">
            <Label htmlFor={`num-${k}`}>{k === 'min' ? 'คะแนนต่ำสุด' : 'คะแนนสูงสุด'}</Label>
            <Input
              id={`num-${k}`}
              inputMode="decimal"
              value={value.numeric[k]}
              disabled={disabled}
              onChange={(e) =>
                onChange({ ...value, numeric: { ...value.numeric, [k]: e.target.value } })
              }
            />
            {err(`config.${k}`) && <p className="text-xs text-destructive">{err(`config.${k}`)}</p>}
          </div>
        ))}
      </div>
    );
  }

  if (value.type === 'YES_NO') {
    return (
      <div className="grid max-w-md grid-cols-2 gap-3">
        {(
          [
            ['yesScore', 'คะแนนเมื่อตอบ "ใช่"'],
            ['noScore', 'คะแนนเมื่อตอบ "ไม่ใช่"'],
          ] as const
        ).map(([k, label]) => (
          <div key={k} className="grid gap-1">
            <Label htmlFor={`yn-${k}`}>{label}</Label>
            <Input
              id={`yn-${k}`}
              inputMode="decimal"
              value={value.yesNo[k]}
              disabled={disabled}
              onChange={(e) =>
                onChange({ ...value, yesNo: { ...value.yesNo, [k]: e.target.value } })
              }
            />
            {err(`config.${k}`) && <p className="text-xs text-destructive">{err(`config.${k}`)}</p>}
          </div>
        ))}
      </div>
    );
  }

  return (
    <p className="text-sm text-muted-foreground">คำถามแบบข้อความใช้เก็บความคิดเห็น ไม่นำมาคำนวณคะแนน</p>
  );
}
