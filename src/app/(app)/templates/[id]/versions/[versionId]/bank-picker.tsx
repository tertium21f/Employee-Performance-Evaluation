'use client';

import { Loader2, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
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
import { ApiError, apiFetch } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';
import { QUESTION_TYPE_LABEL } from '@/modules/questions/labels';
import type { QuestionDetail, QuestionListItem } from '@/modules/questions/service';
import type { BankQuestionForBuilder } from '@/modules/templates/builder-state';

/** Search the Question Bank (active questions only) and add several questions to one section. */
export function BankPicker({
  sections,
  targetKey,
  onTargetChange,
  present,
  categories,
  onAdd,
}: {
  sections: { key: string; title: string }[];
  targetKey: string | null;
  onTargetChange: (key: string) => void;
  present: Set<string>;
  categories: { id: string; name: string }[];
  onAdd: (sectionKey: string, questions: BankQuestionForBuilder[]) => void;
}) {
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState<string>('all');
  const [items, setItems] = useState<QuestionListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      const params = new URLSearchParams({ active: 'true', pageSize: '100' });
      if (search.trim()) params.set('search', search.trim());
      if (categoryId !== 'all') params.set('categoryId', categoryId);
      setLoading(true);
      apiFetch<{ data: QuestionListItem[] }>(`/api/v1/questions?${params}`)
        .then((r) => setItems(r.data))
        .catch((e: unknown) =>
          toast.error(e instanceof ApiError ? e.message : th.errors.unexpected),
        )
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [search, categoryId]);

  const add = async () => {
    if (!targetKey) return;
    setAdding(true);
    try {
      const details: BankQuestionForBuilder[] = [];
      for (const id of selected) {
        details.push((await apiFetch<{ data: QuestionDetail }>(`/api/v1/questions/${id}`)).data);
      }
      onAdd(targetKey, details);
      toast.success(`เพิ่ม ${details.length} คำถามแล้ว`);
      setSelected([]);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : th.errors.unexpected);
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="grid gap-3" data-testid="bank-picker">
      <div className="relative">
        <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
        <Input
          aria-label="ค้นหาคำถาม"
          placeholder="ค้นหารหัสหรือหัวข้อ"
          className="pl-8"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <Select value={categoryId} onValueChange={setCategoryId}>
        <SelectTrigger aria-label="หมวดหมู่คำถาม" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">ทุกหมวดหมู่</SelectItem>
          {categories.map((c) => (
            <SelectItem key={c.id} value={c.id}>
              {c.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <ul
        className="grid max-h-[50vh] gap-1 overflow-y-auto rounded-md border p-1"
        aria-busy={loading}
      >
        {loading && items.length === 0 && (
          <li className="flex items-center gap-2 p-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> {th.common.loading}
          </li>
        )}
        {!loading && items.length === 0 && (
          <li className="p-2 text-sm text-muted-foreground">ไม่พบคำถาม</li>
        )}
        {items.map((q) => {
          const inTemplate = present.has(q.id);
          return (
            <li key={q.id}>
              <Label className="flex items-start gap-2 rounded p-2 font-normal hover:bg-muted has-disabled:opacity-60">
                <Checkbox
                  className="mt-0.5"
                  disabled={inTemplate}
                  checked={inTemplate || selected.includes(q.id)}
                  onCheckedChange={(c) =>
                    setSelected((s) => (c === true ? [...s, q.id] : s.filter((x) => x !== q.id)))
                  }
                  aria-label={`เลือก ${q.code}`}
                />
                <span className="grid min-w-0 gap-0.5">
                  <span className="text-sm">{q.title}</span>
                  <span className="text-xs text-muted-foreground">
                    <span className="font-mono">{q.code}</span> · {QUESTION_TYPE_LABEL[q.type]} ·{' '}
                    {q.category.name}
                    {inTemplate && ' · อยู่ในแบบประเมินแล้ว'}
                  </span>
                </span>
              </Label>
            </li>
          );
        })}
      </ul>
      <div className="grid gap-2">
        <Label>เพิ่มเข้า Section</Label>
        <Select
          value={targetKey ?? ''}
          onValueChange={onTargetChange}
          disabled={sections.length === 0}
        >
          <SelectTrigger aria-label="Section ปลายทาง" className="w-full">
            <SelectValue placeholder="สร้าง Section ก่อน" />
          </SelectTrigger>
          <SelectContent>
            {sections.map((s, i) => (
              <SelectItem key={s.key} value={s.key}>
                {s.title || `Section ${i + 1}`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          disabled={!targetKey || selected.length === 0 || adding}
          onClick={() => void add()}
        >
          {adding && <Loader2 className="animate-spin" />}
          เพิ่มเข้า Section{selected.length > 0 ? ` (${selected.length})` : ''}
        </Button>
      </div>
    </div>
  );
}
