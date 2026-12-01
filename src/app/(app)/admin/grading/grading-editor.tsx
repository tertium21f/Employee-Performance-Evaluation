'use client';

import { ArrowDown, ArrowUp, Loader2, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, apiFetch } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';
import { validateGradingScale, type GradeItem } from '@/modules/grading/grade';
import { ISSUE_TEXT, describeBand } from '@/modules/grading/describe';
import type { GradingScaleView } from '@/modules/grading/admin';
import { formatThaiDateTime } from '@/modules/evaluations/timeline-format';

const NUMBER = /^\d{1,3}(\.\d{1,4})?$/;

function ScaleTable({ items }: { items: GradeItem[] }) {
  return (
    <table className="w-full text-sm" data-testid="grade-table">
      <thead>
        <tr className="border-b text-left text-xs text-muted-foreground">
          <th className="py-2 font-medium">เกรด</th>
          <th className="py-2 font-medium">ความหมาย</th>
          <th className="py-2 font-medium">ช่วงคะแนน</th>
        </tr>
      </thead>
      <tbody>
        {items.map((i, idx) => (
          <tr key={i.code} className="border-b last:border-b-0">
            <td className="py-2 font-medium">{i.code}</td>
            <td className="py-2">{i.label}</td>
            <td className="py-2 tabular-nums">{describeBand(items, idx)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function GradingEditor({
  scale,
  canManage,
}: {
  scale: GradingScaleView;
  canManage: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [items, setItems] = useState<GradeItem[]>(scale.current.items);
  const [note, setNote] = useState('');
  const [serverErrors, setServerErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);

  const numbersOk = items.every(
    (i) => NUMBER.test(i.minScore.trim()) && i.code.trim() && i.label.trim(),
  );
  const issues = numbersOk ? validateGradingScale(items) : [];
  const issueAt = (idx?: number) =>
    issues.filter((i) => i.index === idx).map((i) => ISSUE_TEXT[i.code]);
  const update = (idx: number, patch: Partial<GradeItem>) =>
    setItems((xs) => xs.map((x, j) => (j === idx ? { ...x, ...patch } : x)));
  const move = (idx: number, by: -1 | 1) =>
    setItems((xs) => {
      const next = [...xs];
      [next[idx], next[idx + by]] = [next[idx + by]!, next[idx]!];
      return next;
    });

  const save = async () => {
    setBusy(true);
    setServerErrors({});
    try {
      await apiFetch(`/api/v1/grading-scales/${scale.code}/versions`, {
        method: 'POST',
        json: { basedOnVersionNo: scale.current.versionNo, note, items },
      });
      toast.success('สร้างเกณฑ์เกรดเวอร์ชันใหม่แล้ว');
      setEditing(false);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) setServerErrors(err.details ?? {});
      else if (err instanceof ApiError && err.status === 409) {
        toast.error('มีผู้อื่นสร้างเวอร์ชันใหม่ก่อนหน้า — โหลดข้อมูลล่าสุดแล้ว');
        router.refresh();
      } else toast.error(err instanceof ApiError ? err.message : th.errors.unexpected);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center justify-between gap-2">
            <span>
              เกณฑ์ปัจจุบัน{' '}
              <span className="text-muted-foreground">(เวอร์ชัน {scale.current.versionNo})</span>
            </span>
            {canManage && !editing && (
              <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                <Pencil />
                สร้างเวอร์ชันใหม่
              </Button>
            )}
          </CardTitle>
          <CardDescription>
            {scale.current.usedByPeriods.length
              ? `ใช้อยู่ในรอบ: ${scale.current.usedByPeriods.map((p) => p.name).join(', ')}`
              : 'ยังไม่มีรอบที่ใช้เวอร์ชันนี้'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {editing ? (
            <div className="grid gap-4">
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full min-w-[36rem] text-sm">
                  <thead className="bg-muted">
                    <tr className="text-left">
                      <th className="px-2 py-1.5 font-medium">เกรด</th>
                      <th className="px-2 py-1.5 font-medium">ความหมาย</th>
                      <th className="px-2 py-1.5 font-medium">คะแนนขั้นต่ำ</th>
                      <th className="px-2 py-1.5 font-medium">รวมค่านี้</th>
                      <th className="px-2 py-1.5 font-medium">ช่วง</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((i, idx) => {
                      const errs = [...issueAt(idx), ...(serverErrors[`items.${idx}`] ?? [])];
                      return (
                        <tr key={idx} className="border-t align-top">
                          <td className="w-20 px-2 py-1">
                            <Input
                              aria-label={`รหัสเกรด แถว ${idx + 1}`}
                              value={i.code}
                              onChange={(e) => update(idx, { code: e.target.value.toUpperCase() })}
                            />
                          </td>
                          <td className="px-2 py-1">
                            <Input
                              aria-label={`ความหมาย แถว ${idx + 1}`}
                              value={i.label}
                              onChange={(e) => update(idx, { label: e.target.value })}
                            />
                          </td>
                          <td className="w-24 px-2 py-1">
                            <Input
                              aria-label={`คะแนนขั้นต่ำ แถว ${idx + 1}`}
                              inputMode="decimal"
                              value={i.minScore}
                              aria-invalid={errs.length > 0}
                              onChange={(e) => update(idx, { minScore: e.target.value })}
                            />
                            {errs[0] && <p className="pt-1 text-xs text-destructive">{errs[0]}</p>}
                          </td>
                          <td className="px-2 py-2">
                            <Switch
                              aria-label={`รวมค่านี้ แถว ${idx + 1}`}
                              checked={i.minInclusive}
                              onCheckedChange={(v) => update(idx, { minInclusive: v })}
                            />
                          </td>
                          <td className="px-2 py-2 text-xs whitespace-nowrap text-muted-foreground">
                            {numbersOk && issues.length === 0 ? describeBand(items, idx) : '—'}
                          </td>
                          <td className="px-1 py-1 whitespace-nowrap">
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`เลื่อนแถว ${idx + 1} ขึ้น`}
                              disabled={idx === 0}
                              onClick={() => move(idx, -1)}
                            >
                              <ArrowUp />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`เลื่อนแถว ${idx + 1} ลง`}
                              disabled={idx === items.length - 1}
                              onClick={() => move(idx, 1)}
                            >
                              <ArrowDown />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`ลบแถว ${idx + 1}`}
                              disabled={items.length <= 1}
                              onClick={() => setItems((xs) => xs.filter((_, j) => j !== idx))}
                            >
                              <Trash2 />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {[...issueAt(undefined), ...(serverErrors.items ?? [])].map((m) => (
                <p key={m} className="text-sm text-destructive" role="alert">
                  {m}
                </p>
              ))}
              {!numbersOk && (
                <p className="text-sm text-destructive">
                  กรุณากรอกรหัส ความหมาย และคะแนน (0–100) ให้ครบทุกแถว
                </p>
              )}
              <Button
                variant="outline"
                size="sm"
                className="w-fit"
                onClick={() =>
                  setItems((xs) => [
                    ...xs,
                    { code: '', label: '', minScore: '0', minInclusive: true },
                  ])
                }
              >
                <Plus />
                เพิ่มเกรด
              </Button>
              <div className="grid gap-1.5">
                <Label htmlFor="grading-note">หมายเหตุ / เหตุผล</Label>
                <Textarea
                  id="grading-note"
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setEditing(false);
                    setItems(scale.current.items);
                    setServerErrors({});
                  }}
                >
                  <X />
                  ยกเลิก
                </Button>
                <Button
                  disabled={busy || !numbersOk || issues.length > 0}
                  onClick={() => void save()}
                >
                  {busy ? <Loader2 className="animate-spin" /> : <Save />}
                  บันทึกเป็นเวอร์ชัน {scale.current.versionNo + 1}
                </Button>
              </div>
            </div>
          ) : (
            <ScaleTable items={scale.current.items} />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>ประวัติเวอร์ชัน</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3" data-testid="grading-history">
          {scale.history.map((v) => (
            <details key={v.id} className="rounded-md border p-3 text-sm">
              <summary className="cursor-pointer">
                <span className="font-medium">เวอร์ชัน {v.versionNo}</span> ·{' '}
                {formatThaiDateTime(v.createdAt)}
                {v.createdByName && ` · ${v.createdByName}`}
                {v.usedByPeriods.length > 0 && ` · ใช้ใน ${v.usedByPeriods.length} รอบ`}
              </summary>
              {v.note && <p className="mt-2 text-muted-foreground">{v.note}</p>}
              <div className="mt-2">
                <ScaleTable items={v.items} />
              </div>
            </details>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
