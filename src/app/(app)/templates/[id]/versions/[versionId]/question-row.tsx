'use client';

import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowUp, ChevronDown, GripVertical, RefreshCw, X } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { QUESTION_TYPE_LABEL } from '@/modules/questions/labels';
import {
  isValidWeight,
  type BuilderAction,
  type BuilderQuestion,
} from '@/modules/templates/builder-state';

const FLAGS = [
  ['isRequired', 'บังคับตอบ'],
  ['allowNa', 'N/A'],
  ['requireNaReason', 'เหตุผล N/A'],
  ['requireComment', 'ความคิดเห็น'],
] as const;

export function QuestionRow({
  q,
  sectionKey,
  index,
  count,
  editable,
  dragging,
  error,
  dispatch,
}: {
  q: BuilderQuestion;
  sectionKey: string;
  index: number;
  count: number;
  editable: boolean;
  dragging: 'section' | 'question' | null;
  error: (field: string) => string | undefined;
  dispatch: (a: BuilderAction) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: q.key,
    data: { type: 'question' },
    disabled: { draggable: !editable, droppable: !editable || dragging === 'section' },
  });
  const [showGuidance, setShowGuidance] = useState(!!q.guidance);
  const text = q.type === 'TEXT';
  const outdated =
    q.currentRevision !== null &&
    q.sourceQuestionRevision !== null &&
    q.currentRevision > q.sourceQuestionRevision;
  const update = (patch: Extract<BuilderAction, { type: 'updateQuestion' }>['patch']) =>
    dispatch({ type: 'updateQuestion', key: q.key, patch });
  const badWeight =
    !text && !isValidWeight(q.weight) ? 'ใส่ตัวเลข 0–100 ทศนิยมไม่เกิน 4 ตำแหน่ง' : undefined;
  const fieldError =
    badWeight ??
    [
      'weight',
      'unansweredPolicy',
      'requireNaReason',
      'requireComment',
      'sourceQuestionId',
      'id',
      'guidance',
    ]
      .map(error)
      .find(Boolean);

  return (
    <li
      ref={setNodeRef}
      id={`question-${q.key}`}
      style={{
        transform: CSS.Transform.toString(transform),
        transition: transition,
      }}
      className={cn(
        'grid gap-2 rounded-md border bg-background p-3',
        isDragging && 'z-10 shadow-lg',
      )}
      data-testid="builder-question"
    >
      <div className="flex flex-wrap items-start gap-2">
        {editable && (
          <button
            type="button"
            className="mt-1 cursor-grab touch-none rounded p-0.5 text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            aria-label={`ลาก ${q.code}`}
            {...attributes}
            {...listeners}
          >
            <GripVertical className="size-4" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <p className="font-medium">{q.title}</p>
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span className="font-mono">{q.code}</span>·<span>{QUESTION_TYPE_LABEL[q.type]}</span>
            {q.categoryName && (
              <>
                ·<span>{q.categoryName}</span>
              </>
            )}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            {outdated && (
              <Badge
                variant="outline"
                className="border-amber-500 text-amber-700 dark:text-amber-400"
              >
                มีการแก้ไขใน Question Bank (rev {q.sourceQuestionRevision} → {q.currentRevision})
              </Badge>
            )}
            {q.refresh && <Badge variant="secondary">จะอัปเดตเมื่อบันทึก</Badge>}
            {!q.sourceActive && q.sourceQuestionId && q.id && (
              <Badge variant="outline">คำถามต้นทางถูกปิดใช้งาน</Badge>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Label className="sr-only" htmlFor={`w-${q.key}`}>
            น้ำหนัก {q.code}
          </Label>
          <Input
            id={`w-${q.key}`}
            aria-label={`น้ำหนัก ${q.code}`}
            inputMode="decimal"
            className="h-9 w-24 text-right tabular-nums"
            value={text ? '0' : q.weight}
            disabled={!editable || text}
            aria-invalid={!!badWeight || !!error('weight')}
            onChange={(e) => update({ weight: e.target.value })}
          />
          <span className="text-sm text-muted-foreground">%</span>
        </div>
        {editable && (
          <div className="flex">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`นำ ${q.code} ออก`}
              onClick={() => dispatch({ type: 'removeQuestion', key: q.key })}
            >
              <X />
            </Button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {FLAGS.filter(([k]) => !(text && k === 'requireComment')).map(([k, label]) => (
          <Label key={k} className="flex items-center gap-1.5 font-normal">
            <Switch
              checked={q[k]}
              disabled={!editable || (k === 'requireNaReason' && !q.allowNa)}
              onCheckedChange={(v) => update({ [k]: v })}
              aria-label={`${label} — ${q.code}`}
            />
            {label}
          </Label>
        ))}
        {!q.isRequired && !text && (
          <Select
            value={q.unansweredPolicy}
            disabled={!editable}
            onValueChange={(v) => update({ unansweredPolicy: v as 'EXCLUDE' | 'ZERO' })}
          >
            <SelectTrigger className="h-8 w-auto" aria-label={`เมื่อไม่ได้ตอบ — ${q.code}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="EXCLUDE">ไม่ตอบ = ไม่นับ</SelectItem>
              <SelectItem value="ZERO">ไม่ตอบ = 0 คะแนน</SelectItem>
            </SelectContent>
          </Select>
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8"
          aria-expanded={showGuidance}
          onClick={() => setShowGuidance((v) => !v)}
        >
          <ChevronDown className={cn('transition-transform', showGuidance && 'rotate-180')} />
          คำแนะนำสำหรับผู้ประเมิน
        </Button>
        {editable && outdated && !q.refresh && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8"
            onClick={() => dispatch({ type: 'markRefresh', key: q.key })}
          >
            <RefreshCw />
            อัปเดตจาก Question Bank
          </Button>
        )}
        {editable && (
          <span className="ml-auto flex">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label={`เลื่อน ${q.code} ขึ้น`}
              disabled={index === 0}
              onClick={() =>
                dispatch({
                  type: 'moveQuestion',
                  key: q.key,
                  toSectionKey: sectionKey,
                  toIndex: index - 1,
                })
              }
            >
              <ArrowUp />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label={`เลื่อน ${q.code} ลง`}
              disabled={index === count - 1}
              onClick={() =>
                dispatch({
                  type: 'moveQuestion',
                  key: q.key,
                  toSectionKey: sectionKey,
                  toIndex: index + 1,
                })
              }
            >
              <ArrowDown />
            </Button>
          </span>
        )}
      </div>
      {showGuidance && (
        <Textarea
          aria-label={`คำแนะนำสำหรับผู้ประเมิน — ${q.code}`}
          rows={2}
          placeholder="เช่น ดูจากผลงานจริงในช่วงการประเมิน"
          value={q.guidance ?? ''}
          disabled={!editable}
          onChange={(e) => update({ guidance: e.target.value || null })}
        />
      )}
      {fieldError && <p className="text-sm text-destructive">{fieldError}</p>}
    </li>
  );
}
