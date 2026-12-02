'use client';

import { useDroppable } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowUp, Divide, GripVertical, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ConfirmAction } from '@/components/confirm-action';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
  isValidWeight,
  type BuilderAction,
  type BuilderSection,
} from '@/modules/templates/builder-state';
import { QuestionRow } from './question-row';
import { WeightSum } from './weight-sum';

export function SectionCard({
  section: s,
  index,
  count,
  sum,
  editable,
  canPick,
  dragging,
  errors,
  dispatch,
  onAddQuestions,
}: {
  section: BuilderSection;
  index: number;
  count: number;
  sum: { questionSum: string; scored: boolean };
  editable: boolean;
  canPick: boolean;
  /** what is being dragged: only matching targets accept drops (keeps keyboard dragging predictable) */
  dragging: 'section' | 'question' | null;
  /** field errors of this section keyed by the path after `sections.{i}.` */
  errors: (path: string) => string | undefined;
  dispatch: (a: BuilderAction) => void;
  onAddQuestions: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: s.key,
    data: { type: 'section' },
    disabled: { draggable: !editable, droppable: !editable || dragging === 'question' },
  });
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `drop:${s.key}`,
    data: { type: 'section-drop', sectionKey: s.key },
    // only an empty section needs a drop zone; otherwise questions are the targets
    disabled: !editable || dragging !== 'question' || s.questions.length > 0,
  });
  const [confirmRemove, setConfirmRemove] = useState(false);
  const textOnly = s.questions.length > 0 && !sum.scored;
  const label = s.title || `Section ${index + 1}`;
  const badWeight = !isValidWeight(s.weight) ? 'ใส่ตัวเลข 0–100 ทศนิยมไม่เกิน 4 ตำแหน่ง' : undefined;

  return (
    <section
      ref={setNodeRef}
      id={`section-${s.key}`}
      style={{
        transform: CSS.Transform.toString(transform),
        transition: transition,
      }}
      className={cn('grid gap-3 rounded-lg border bg-card p-4', isDragging && 'z-20 shadow-lg')}
      aria-label={`Section ${label}`}
      data-testid="builder-section"
    >
      <div className="flex flex-wrap items-center gap-2">
        {editable && (
          <button
            type="button"
            className="cursor-grab touch-none rounded p-0.5 text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            aria-label={`ลาก Section ${label}`}
            {...attributes}
            {...listeners}
          >
            <GripVertical className="size-5" />
          </button>
        )}
        <Input
          aria-label={`ชื่อ Section ที่ ${index + 1}`}
          className="h-9 min-w-48 flex-1 font-medium"
          value={s.title}
          disabled={!editable}
          aria-invalid={!!errors('title')}
          onChange={(e) =>
            dispatch({ type: 'updateSection', key: s.key, patch: { title: e.target.value } })
          }
        />
        <div className="flex items-center gap-1">
          <span className="text-sm text-muted-foreground">น้ำหนัก</span>
          <Input
            aria-label={`น้ำหนัก Section ${label}`}
            inputMode="decimal"
            className="h-9 w-24 text-right tabular-nums"
            value={s.weight}
            disabled={!editable}
            aria-invalid={!!badWeight || !!errors('weight')}
            onChange={(e) =>
              dispatch({ type: 'updateSection', key: s.key, patch: { weight: e.target.value } })
            }
          />
          <span className="text-sm text-muted-foreground">%</span>
        </div>
        {editable && (
          <div className="flex">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`เลื่อน Section ${label} ขึ้น`}
              disabled={index === 0}
              onClick={() => dispatch({ type: 'moveSection', from: index, to: index - 1 })}
            >
              <ArrowUp />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`เลื่อน Section ${label} ลง`}
              disabled={index === count - 1}
              onClick={() => dispatch({ type: 'moveSection', from: index, to: index + 1 })}
            >
              <ArrowDown />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`ลบ Section ${label}`}
              onClick={() =>
                s.questions.length
                  ? setConfirmRemove(true)
                  : dispatch({ type: 'removeSection', key: s.key })
              }
            >
              <Trash2 />
            </Button>
          </div>
        )}
      </div>
      {(badWeight || errors('title') || errors('weight')) && (
        <p className="text-sm text-destructive">
          {badWeight ?? errors('title') ?? errors('weight')}
        </p>
      )}
      {(editable || s.description) && (
        <Textarea
          aria-label={`คำอธิบาย Section ${label}`}
          rows={1}
          placeholder="คำอธิบาย Section (ไม่บังคับ)"
          value={s.description}
          disabled={!editable}
          onChange={(e) =>
            dispatch({ type: 'updateSection', key: s.key, patch: { description: e.target.value } })
          }
        />
      )}

      <SortableContext items={s.questions.map((q) => q.key)} strategy={verticalListSortingStrategy}>
        <ol
          ref={setDropRef}
          className={cn(
            'grid min-h-14 gap-2 rounded-md',
            isOver && 'bg-primary/5 ring-2 ring-primary/30',
          )}
        >
          {s.questions.length === 0 && (
            <li className="grid place-items-center rounded-md border border-dashed p-4 text-sm text-muted-foreground">
              ยังไม่มีคำถาม{editable ? ' — เพิ่มจาก Question Bank หรือลากคำถามมาวางที่นี่' : ''}
            </li>
          )}
          {s.questions.map((q, qi) => (
            <QuestionRow
              key={q.key}
              q={q}
              sectionKey={s.key}
              index={qi}
              count={s.questions.length}
              editable={editable}
              dragging={dragging}
              error={(field) =>
                errors(`questions.${qi}.${field}`) ??
                (field === 'id' ? errors(`questions.${qi}`) : undefined)
              }
              dispatch={dispatch}
            />
          ))}
        </ol>
      </SortableContext>

      <div className="flex flex-wrap items-center gap-2">
        {editable && canPick && (
          <Button type="button" variant="outline" size="sm" onClick={onAddQuestions}>
            <Plus />
            เพิ่มคำถาม
          </Button>
        )}
        {editable && sum.scored && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => dispatch({ type: 'splitEvenly', sectionKey: s.key })}
          >
            <Divide />
            แบ่งน้ำหนักเท่ากัน
          </Button>
        )}
        <span className="ml-auto">
          {sum.scored ? (
            <WeightSum label="รวม" sum={sum.questionSum} />
          ) : (
            <span className="text-sm text-muted-foreground">
              {textOnly
                ? 'ไม่คิดคะแนน (มีแต่คำถามแบบข้อความ — น้ำหนัก Section ต้องเป็น 0)'
                : 'ยังไม่มีคำถามคิดคะแนน'}
            </span>
          )}
        </span>
      </div>
      <ConfirmAction
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title={`ลบ Section "${label}"?`}
        description={`คำถาม ${s.questions.length} ข้อใน Section นี้จะถูกนำออกจากแบบประเมิน (ไม่กระทบ Question Bank)`}
        onConfirm={() => {
          setConfirmRemove(false);
          dispatch({ type: 'removeSection', key: s.key });
        }}
      />
    </section>
  );
}
