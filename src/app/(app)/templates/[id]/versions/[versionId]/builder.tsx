'use client';

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { ArrowLeft, Eye, Loader2, Plus, Send } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useReducer, useState, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { VersionStatusBadge } from '@/components/version-status-badge';
import { ApiError, apiFetch } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';
import {
  builderReducer,
  fromVersion,
  toContentBody,
  toSnapshot,
  type BankQuestionForBuilder,
} from '@/modules/templates/builder-state';
import { publishIssues, type PublishIssue } from '@/modules/templates/issues';
import { weightSums } from '@/modules/templates/mapping';
import type { VersionDetail } from '@/modules/templates/versions';
import { BankPicker } from './bank-picker';
import { PublishIssues } from './publish-issues';
import { SectionCard } from './section-card';
import { WeightSum } from './weight-sum';

const WIDE = '(min-width: 1280px)';
const UNSAVED = 'มีการแก้ไขที่ยังไม่ได้บันทึก ต้องการออกจากหน้านี้หรือไม่?';
function useWide() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(WIDE);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(WIDE).matches,
    () => true,
  );
}

export function Builder({
  templateName,
  version: v,
  categories,
  editable,
  canPublish,
  canPickQuestions,
}: {
  templateName: string;
  version: VersionDetail;
  categories: { id: string; name: string }[];
  editable: boolean;
  canPublish: boolean;
  canPickQuestions: boolean;
}) {
  const router = useRouter();
  const wide = useWide();
  const [state, dispatch] = useReducer(builderReducer, v, fromVersion);
  const [initial] = useState(() => JSON.stringify(toContentBody(fromVersion(v), v.version)));
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'publish' | null>(null);
  const [showIssues, setShowIssues] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [dragging, setDragging] = useState<'section' | 'question' | null>(null);
  const [target, setTarget] = useState<string | null>(state.sections.at(-1)?.key ?? null);

  const dirty = JSON.stringify(toContentBody(state, v.version)) !== initial;
  const snapshot = useMemo(() => toSnapshot(state), [state]);
  const sums = useMemo(() => weightSums(snapshot), [snapshot]);
  const issues: PublishIssue[] = useMemo(() => publishIssues(snapshot), [snapshot]);
  const present = useMemo(
    () =>
      new Set(
        state.sections
          .flatMap((s) => s.questions.map((q) => q.sourceQuestionId))
          .filter((x): x is string => !!x),
      ),
    [state],
  );
  const targetKey =
    target && state.sections.some((s) => s.key === target)
      ? target
      : (state.sections.at(-1)?.key ?? null);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    // Next.js client navigation never fires beforeunload: confirm in-app link clicks too.
    // Capture phase on document runs before <Link>'s handler, which skips default-prevented clicks.
    const guardLinks = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
        return;
      const a = (e.target as Element | null)?.closest('a[href]');
      if (
        !(a instanceof HTMLAnchorElement) ||
        a.target === '_blank' ||
        a.origin !== location.origin
      )
        return;
      if (!window.confirm(UNSAVED)) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', guardLinks, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', guardLinks, true);
    };
  }, [dirty]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const sectionOf = (key: string) =>
    state.sections.findIndex((s) => s.key === key || s.questions.some((q) => q.key === key));
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setDragging(null);
    if (!over || active.id === over.id) return;
    const activeKey = String(active.id);
    const overKey = String(over.id);
    if (active.data.current?.type === 'section') {
      const to = sectionOf(overKey.replace(/^drop:/, ''));
      const from = sectionOf(activeKey);
      if (from >= 0 && to >= 0 && from !== to) dispatch({ type: 'moveSection', from, to });
      return;
    }
    if (over.data.current?.type === 'section-drop') {
      const sectionKey = over.data.current.sectionKey as string;
      const sec = state.sections.find((s) => s.key === sectionKey)!;
      dispatch({
        type: 'moveQuestion',
        key: activeKey,
        toSectionKey: sectionKey,
        toIndex: sec.questions.length,
      });
      return;
    }
    const si = sectionOf(overKey);
    if (si < 0) return;
    const sec = state.sections[si]!;
    const qi = sec.questions.findIndex((q) => q.key === overKey);
    dispatch({
      type: 'moveQuestion',
      key: activeKey,
      toSectionKey: sec.key,
      toIndex: qi < 0 ? sec.questions.length : qi,
    });
  };

  const fail = (err: unknown) => {
    if (err instanceof ApiError) {
      setErrors(err.details ?? {});
      setMessage(err.message);
      if (err.code === 'VERSION_CONFLICT') {
        toast.error(err.message);
        router.refresh();
      }
    } else setMessage(th.errors.unexpected);
  };

  /** PUT the whole draft; returns the new row version, or null when it failed. */
  const save = async (): Promise<number | null> => {
    setErrors({});
    setMessage(null);
    try {
      const res = await apiFetch<{ data: VersionDetail }>(
        `/api/v1/template-versions/${v.id}/content`,
        {
          method: 'PUT',
          json: toContentBody(state, v.version),
        },
      );
      return res.data.version;
    } catch (err) {
      fail(err);
      return null;
    }
  };

  const onSave = async () => {
    setBusy('save');
    const next = await save();
    setBusy(null);
    if (next !== null) {
      toast.success(th.common.saved);
      router.refresh();
    }
  };

  const onPublish = async () => {
    if (issues.length > 0) {
      setShowIssues(true);
      toast.error('ยังเผยแพร่ไม่ได้ กรุณาแก้ตามรายการ');
      return;
    }
    setBusy('publish');
    const rowVersion = dirty ? await save() : v.version;
    if (rowVersion === null) {
      setBusy(null);
      return;
    }
    try {
      await apiFetch(`/api/v1/template-versions/${v.id}/publish`, {
        method: 'POST',
        json: { version: rowVersion },
      });
      toast.success(`เผยแพร่เวอร์ชัน ${v.versionNo} แล้ว`);
      router.push(`/templates/${v.templateId}`);
      router.refresh();
    } catch (err) {
      setShowIssues(true);
      fail(err);
      router.refresh();
    } finally {
      setBusy(null);
    }
  };

  const err = (path: string) => errors[path]?.[0];
  const openPicker = (sectionKey?: string) => {
    if (sectionKey) setTarget(sectionKey);
    if (!wide) setPickerOpen(true);
  };
  const addFromBank = (sectionKey: string, questions: BankQuestionForBuilder[]) => {
    dispatch({ type: 'addQuestions', sectionKey, questions });
    setPickerOpen(false);
  };
  const picker = (
    <BankPicker
      sections={state.sections.map((s) => ({ key: s.key, title: s.title }))}
      targetKey={targetKey}
      onTargetChange={setTarget}
      present={present}
      categories={categories}
      onAdd={addFromBank}
    />
  );
  const showPicker = editable && canPickQuestions;

  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="grid gap-1">
          <Link
            href={`/templates/${v.templateId}`}
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"
          >
            <ArrowLeft className="size-4" /> {v.templateCode}
          </Link>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
            {templateName} <span className="text-muted-foreground">v{v.versionNo}</span>
            <VersionStatusBadge status={v.status} />
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {dirty ? (
            <Button variant="outline" disabled title="บันทึกก่อนจึงจะดู Preview ได้">
              <Eye />
              Preview
            </Button>
          ) : (
            <Button asChild variant="outline">
              <Link href={`/templates/${v.templateId}/versions/${v.id}/preview`}>
                <Eye />
                Preview
              </Link>
            </Button>
          )}
          {editable && (
            <Button
              variant="outline"
              disabled={busy !== null || !dirty}
              onClick={() => void onSave()}
            >
              {busy === 'save' && <Loader2 className="animate-spin" />}
              {th.common.save}
            </Button>
          )}
          {canPublish && editable && (
            <Button disabled={busy !== null} onClick={() => void onPublish()}>
              {busy === 'publish' ? <Loader2 className="animate-spin" /> : <Send />}
              Publish
            </Button>
          )}
        </div>
      </div>

      {!editable && (
        <Alert>
          <AlertDescription>
            {v.status === 'DRAFT'
              ? 'คุณดูได้อย่างเดียว (ไม่มีสิทธิ์แก้ไขแบบประเมิน)'
              : 'เวอร์ชันนี้เผยแพร่แล้วจึงแก้ไขไม่ได้ หากต้องการแก้ ให้สร้างเวอร์ชันใหม่ที่หน้าแบบประเมิน'}
          </AlertDescription>
        </Alert>
      )}
      {message && (
        <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{message}</p>
      )}
      {showIssues && editable && <PublishIssues issues={issues} />}

      <div className={showPicker ? 'grid gap-4 xl:grid-cols-[22rem_minmax(0,1fr)]' : 'grid gap-4'}>
        {showPicker && wide && (
          <aside className="xl:sticky xl:top-20 xl:self-start">
            <Card>
              <CardHeader>
                <CardTitle>Question Bank</CardTitle>
              </CardHeader>
              <CardContent>{picker}</CardContent>
            </Card>
          </aside>
        )}

        <div className="grid min-w-0 gap-4">
          <Card>
            <CardContent className="grid gap-3 pt-6">
              <div className="grid gap-2">
                <Label htmlFor="v-name">ชื่อแบบประเมิน (ที่ผู้ประเมินเห็น)</Label>
                <Input
                  id="v-name"
                  value={state.name}
                  disabled={!editable}
                  aria-invalid={!!err('name')}
                  onChange={(e) => dispatch({ type: 'setMeta', patch: { name: e.target.value } })}
                />
                {err('name') && <p className="text-sm text-destructive">{err('name')}</p>}
              </div>
              <div className="grid gap-2">
                <Label htmlFor="v-desc">คำอธิบาย (ไม่บังคับ)</Label>
                <Textarea
                  id="v-desc"
                  rows={2}
                  value={state.description}
                  disabled={!editable}
                  onChange={(e) =>
                    dispatch({ type: 'setMeta', patch: { description: e.target.value } })
                  }
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="v-instr">คำแนะนำสำหรับผู้ประเมิน (ไม่บังคับ)</Label>
                <Textarea
                  id="v-instr"
                  rows={3}
                  value={state.evaluatorInstructions}
                  disabled={!editable}
                  onChange={(e) =>
                    dispatch({ type: 'setMeta', patch: { evaluatorInstructions: e.target.value } })
                  }
                />
                {err('evaluatorInstructions') && (
                  <p className="text-sm text-destructive">{err('evaluatorInstructions')}</p>
                )}
              </div>
            </CardContent>
          </Card>

          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={({ active }) =>
              setDragging(active.data.current?.type === 'section' ? 'section' : 'question')
            }
            onDragCancel={() => setDragging(null)}
            onDragEnd={onDragEnd}
          >
            <SortableContext
              items={state.sections.map((s) => s.key)}
              strategy={verticalListSortingStrategy}
            >
              {state.sections.map((s, i) => (
                <SectionCard
                  key={s.key}
                  section={s}
                  index={i}
                  count={state.sections.length}
                  sum={sums.sections[i]!}
                  editable={editable}
                  canPick={showPicker}
                  dragging={dragging}
                  errors={(path) => err(`sections.${i}.${path}`)}
                  dispatch={dispatch}
                  onAddQuestions={() => openPicker(s.key)}
                />
              ))}
            </SortableContext>
          </DndContext>

          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed p-3">
            {editable && (
              <Button
                type="button"
                variant="outline"
                onClick={() => dispatch({ type: 'addSection' })}
              >
                <Plus />
                เพิ่ม Section
              </Button>
            )}
            {err('sections') && <p className="text-sm text-destructive">{err('sections')}</p>}
            <span className="ml-auto">
              <WeightSum label="รวมทุก Section" sum={sums.sectionSum} />
            </span>
          </div>
        </div>
      </div>

      {showPicker && !wide && (
        <Sheet open={pickerOpen} onOpenChange={setPickerOpen}>
          <SheetContent className="w-full overflow-y-auto sm:max-w-md">
            <SheetHeader>
              <SheetTitle>เพิ่มคำถามจาก Question Bank</SheetTitle>
              <SheetDescription>เลือกได้หลายข้อ คำถามที่อยู่ในแบบประเมินแล้วจะเลือกซ้ำไม่ได้</SheetDescription>
            </SheetHeader>
            <div className="px-4 pb-4">{picker}</div>
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}
