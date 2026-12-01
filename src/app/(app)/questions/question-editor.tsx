'use client';

import { Copy, Info, Loader2, Power, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmAction } from '@/components/confirm-action';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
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
import { ApiError, apiFetch } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';
import { QUESTION_TYPES, type QuestionTypeValue } from '@/modules/questions/definition';
import { QUESTION_TYPE_LABEL } from '@/modules/questions/labels';
import type { QuestionDetail } from '@/modules/questions/service';
import {
  defaultsFor,
  definitionBody,
  DefinitionEditor,
  newKey,
  type DefinitionState,
} from './definition-editor';
import { QuestionPreview } from './question-preview';

interface Option {
  id: string;
  name: string;
}
export interface EditorProps {
  question: QuestionDetail | null;
  categories: Option[];
  departments: Option[];
  positions: (Option & { departmentId: string | null })[];
  defaultScale: { level: number; description: string; score: string }[];
  canEdit: boolean;
  canCreate: boolean;
  canDelete: boolean;
}

function initialDefinition(
  q: QuestionDetail | null,
  defaultScale: EditorProps['defaultScale'],
): DefinitionState {
  if (!q) return { type: 'RATING', ...defaultsFor('RATING', defaultScale) };
  const config = (q.config ?? {}) as Record<string, string>;
  return {
    type: q.type,
    options: q.options.map((o) => ({
      key: newKey(),
      valueLabel: o.valueLabel,
      description: o.description ?? '',
      score: o.score,
    })),
    numeric: { min: config.min ?? '0', max: config.max ?? '10' },
    yesNo: { yesScore: config.yesScore ?? '100', noScore: config.noScore ?? '0' },
  };
}

export function QuestionEditor(props: EditorProps) {
  const { question: q } = props;
  const router = useRouter();
  const readOnly = q ? !props.canEdit : !props.canCreate;
  const [code, setCode] = useState(q?.code ?? '');
  const [title, setTitle] = useState(q?.title ?? '');
  const [description, setDescription] = useState(q?.description ?? '');
  const [categoryId, setCategoryId] = useState(q?.category.id ?? '');
  const [definition, setDefinition] = useState<DefinitionState>(() =>
    initialDefinition(q, props.defaultScale),
  );
  const [flags, setFlags] = useState({
    isRequired: q?.isRequired ?? true,
    unansweredPolicy: q?.unansweredPolicy ?? ('EXCLUDE' as 'EXCLUDE' | 'ZERO'),
    allowNa: q?.allowNa ?? false,
    requireNaReason: q?.requireNaReason ?? false,
    requireComment: q?.requireComment ?? false,
  });
  const [departmentIds, setDepartmentIds] = useState<string[]>(q?.departmentIds ?? []);
  const [positionIds, setPositionIds] = useState<string[]>(q?.positionIds ?? []);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<'delete' | 'toggle' | null>(null);

  const normalize = (f: typeof flags, type: QuestionTypeValue) => {
    const next = { ...f };
    if (!next.allowNa) next.requireNaReason = false;
    if (next.isRequired || type === 'TEXT') next.unansweredPolicy = 'EXCLUDE';
    if (type === 'TEXT') next.requireComment = false;
    return next;
  };
  const changeType = (type: QuestionTypeValue) => {
    setDefinition({ type, ...defaultsFor(type, props.defaultScale) });
    setFlags((f) => normalize(f, type));
  };
  const setFlag = <K extends keyof typeof flags>(k: K, v: (typeof flags)[K]) =>
    setFlags((f) => normalize({ ...f, [k]: v }, definition.type));
  const toggle = (list: string[], id: string, on: boolean) =>
    on ? [...list, id] : list.filter((x) => x !== id);
  const positions = departmentIds.length
    ? props.positions.filter((p) => !p.departmentId || departmentIds.includes(p.departmentId))
    : props.positions;

  const handle = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErrors({});
    setMessage(null);
    try {
      await fn();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.details ?? {});
        setMessage(err.message);
        if (err.code === 'VERSION_CONFLICT') {
          // the editor remounts with fresh data (keyed by version), so explain it in a toast
          toast.error(err.message);
          router.refresh();
        }
      } else setMessage(th.errors.unexpected);
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    handle(async () => {
      const body = {
        code,
        title,
        description: description || null,
        categoryId,
        ...flags,
        ...definitionBody(definition),
        departmentIds,
        positionIds,
      };
      if (q) {
        await apiFetch(`/api/v1/questions/${q.id}`, {
          method: 'PATCH',
          json: { ...body, version: q.version },
        });
        toast.success(th.common.saved);
        router.refresh();
      } else {
        const { id } = await apiFetch<{ id: string }>('/api/v1/questions', {
          method: 'POST',
          json: body,
        });
        toast.success(th.common.saved);
        router.push(`/questions/${id}`);
      }
    });

  const duplicate = () =>
    handle(async () => {
      const { id } = await apiFetch<{ id: string }>(`/api/v1/questions/${q!.id}/duplicate`, {
        method: 'POST',
      });
      toast.success('สร้างสำเนาแล้ว');
      router.push(`/questions/${id}`);
    });

  const runConfirm = () =>
    handle(async () => {
      const kind = confirm;
      setConfirm(null);
      if (kind === 'delete') {
        await apiFetch(`/api/v1/questions/${q!.id}`, { method: 'DELETE' });
        toast.success('ลบคำถามแล้ว');
        router.push('/questions');
      } else {
        await apiFetch(`/api/v1/questions/${q!.id}`, {
          method: 'PATCH',
          json: { version: q!.version, isActive: !q!.isActive },
        });
        toast.success(th.common.saved);
        router.refresh();
      }
    });

  const err = (k: string) =>
    errors[k]?.[0] ? <p className="text-sm text-destructive">{errors[k]?.[0]}</p> : null;

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_26rem]">
      <form
        className="grid min-w-0 gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {q && q.usageCount > 0 && (
          <Alert>
            <Info className="size-4" />
            <AlertDescription>
              คำถามนี้ถูกใช้ใน {q.usageCount} แบบประเมิน — การแก้ไขที่นี่ไม่กระทบแบบประเมินที่เผยแพร่แล้ว และลบไม่ได้
            </AlertDescription>
          </Alert>
        )}
        {message && (
          <p className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">{message}</p>
        )}

        <Card>
          <CardHeader>
            <CardTitle>ข้อมูลคำถาม</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="grid gap-2">
                <Label htmlFor="q-code">รหัส</Label>
                <Input
                  id="q-code"
                  value={code}
                  disabled={readOnly}
                  onChange={(e) => setCode(e.target.value)}
                />
                {err('code')}
              </div>
              <div className="grid gap-2 sm:col-span-2">
                <Label>หมวดหมู่</Label>
                <Select value={categoryId} disabled={readOnly} onValueChange={setCategoryId}>
                  <SelectTrigger aria-label="หมวดหมู่" className="w-full">
                    <SelectValue placeholder="เลือกหมวดหมู่" />
                  </SelectTrigger>
                  <SelectContent>
                    {props.categories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {err('categoryId')}
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="q-title">หัวข้อคำถาม</Label>
              <Input
                id="q-title"
                value={title}
                disabled={readOnly}
                onChange={(e) => setTitle(e.target.value)}
              />
              {err('title')}
            </div>
            <div className="grid gap-2">
              <Label htmlFor="q-desc">คำอธิบาย / แนวทางการประเมิน (ไม่บังคับ)</Label>
              <Textarea
                id="q-desc"
                value={description}
                disabled={readOnly}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>รูปแบบคำตอบและคะแนน</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="grid max-w-xs gap-2">
              <Label>ชนิดคำถาม</Label>
              <Select
                value={definition.type}
                disabled={readOnly}
                onValueChange={(t) => changeType(t as QuestionTypeValue)}
              >
                <SelectTrigger aria-label="ชนิดคำถาม">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {QUESTION_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {QUESTION_TYPE_LABEL[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DefinitionEditor
              value={definition}
              onChange={setDefinition}
              disabled={readOnly}
              errors={errors}
              onResetScale={() =>
                setDefinition({ ...definition, ...defaultsFor('RATING', props.defaultScale) })
              }
            />
            {err('definition')}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>เงื่อนไข</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {(
              [
                ['isRequired', 'บังคับตอบ'],
                ['allowNa', 'อนุญาตให้เลือก N/A'],
                ['requireNaReason', 'ต้องระบุเหตุผลเมื่อเลือก N/A'],
                ['requireComment', 'ต้องระบุความคิดเห็นประกอบ'],
              ] as const
            ).map(([k, label]) => (
              <div key={k} className="flex items-center gap-2">
                <Switch
                  id={`flag-${k}`}
                  checked={flags[k]}
                  disabled={
                    readOnly ||
                    (k === 'requireNaReason' && !flags.allowNa) ||
                    (k === 'requireComment' && definition.type === 'TEXT')
                  }
                  onCheckedChange={(v) => setFlag(k, v)}
                />
                <Label htmlFor={`flag-${k}`} className="font-normal">
                  {label}
                </Label>
              </div>
            ))}
            {!flags.isRequired && definition.type !== 'TEXT' && (
              <div className="grid max-w-sm gap-2">
                <Label>เมื่อไม่ได้ตอบ</Label>
                <Select
                  value={flags.unansweredPolicy}
                  disabled={readOnly}
                  onValueChange={(v) => setFlag('unansweredPolicy', v as 'EXCLUDE' | 'ZERO')}
                >
                  <SelectTrigger aria-label="เมื่อไม่ได้ตอบ">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="EXCLUDE">ไม่นำมาคิดคะแนน (เหมือน N/A)</SelectItem>
                    <SelectItem value="ZERO">นับเป็น 0 คะแนน</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            {err('requireNaReason')}
            {err('unansweredPolicy')}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>ใช้กับแผนก / ตำแหน่ง</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <p className="text-sm text-muted-foreground">
              ไม่เลือก = ใช้ได้ทุกแผนก/ทุกตำแหน่ง (ใช้สำหรับกรองตอนสร้างแบบประเมิน)
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              {props.departments.map((d) => (
                <label key={d.id} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={departmentIds.includes(d.id)}
                    disabled={readOnly}
                    onCheckedChange={(c) =>
                      setDepartmentIds(toggle(departmentIds, d.id, c === true))
                    }
                  />
                  {d.name}
                </label>
              ))}
            </div>
            {positions.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-3">
                {positions.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={positionIds.includes(p.id)}
                      disabled={readOnly}
                      onCheckedChange={(c) => setPositionIds(toggle(positionIds, p.id, c === true))}
                    />
                    {p.name}
                  </label>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* each action follows its own permission (PATCH = edit; toggle also needs delete) */}
        <div className="flex flex-wrap gap-2">
          {!readOnly && (
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />}
              {th.common.save}
            </Button>
          )}
          {q && props.canCreate && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void duplicate()}
            >
              <Copy />
              Duplicate
            </Button>
          )}
          {q && props.canEdit && props.canDelete && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setConfirm('toggle')}
            >
              <Power />
              {q.isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
            </Button>
          )}
          {q && props.canDelete && (
            <Button
              type="button"
              variant="outline"
              disabled={busy || q.usageCount > 0}
              onClick={() => setConfirm('delete')}
            >
              <Trash2 />
              {th.common.delete}
            </Button>
          )}
        </div>
      </form>

      <div className="min-w-0 xl:sticky xl:top-20 xl:self-start">
        <QuestionPreview
          key={`${definition.type}-${flags.allowNa}`}
          title={title}
          description={description}
          definition={definition}
          flags={flags}
        />
      </div>

      <ConfirmAction
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={
          confirm === 'delete' ? 'ลบคำถามนี้?' : q?.isActive ? 'ปิดใช้งานคำถามนี้?' : 'เปิดใช้งานคำถามนี้?'
        }
        description={
          confirm === 'delete'
            ? 'ลบได้เฉพาะคำถามที่ยังไม่เคยถูกใช้ในแบบประเมิน'
            : 'คำถามที่ปิดใช้งานจะไม่แสดงเมื่อเลือกคำถามใส่แบบประเมินใหม่'
        }
        onConfirm={() => void runConfirm()}
      />
    </div>
  );
}
