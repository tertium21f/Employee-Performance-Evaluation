'use client';

import { ImageUp, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import { ApiError, apiFetch } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';
import type { SettingsView } from '@/modules/settings/admin';
import type { SettingKey } from '@/modules/settings/schemas';

type Values = SettingsView['values'];
type Errors = Partial<Record<string, string[]>>;

const SUMMARY = [
  ['strengths', 'จุดแข็ง'],
  ['improvements', 'จุดที่ควรปรับปรุง'],
  ['developmentPlan', 'แนวทางพัฒนา'],
] as const;

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id?: string;
  label: string;
  hint?: string;
  error?: string[];
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error?.[0] && <p className="text-sm text-destructive">{error[0]}</p>}
    </div>
  );
}

function Toggle({
  id,
  label,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-3">
      <Label htmlFor={id} className="font-normal">
        {label}
      </Label>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}

export function SettingsForm({ view, canEdit }: { view: SettingsView; canEdit: boolean }) {
  const router = useRouter();
  const [v, setV] = useState<Values>(view.values);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends SettingKey>(key: K, value: Values[K]) =>
    setV((x) => ({ ...x, [key]: value }));
  const disabled = !canEdit || busy;

  const changed = (Object.keys(v) as SettingKey[]).filter(
    (k) => view.editable.includes(k) && JSON.stringify(v[k]) !== JSON.stringify(view.values[k]),
  );

  const save = async () => {
    setBusy(true);
    setErrors({});
    try {
      await apiFetch('/api/v1/settings', {
        method: 'PUT',
        json: {
          values: Object.fromEntries(changed.map((k) => [k, v[k]])),
          versions: Object.fromEntries(changed.map((k) => [k, view.versions[k] ?? 0])),
        },
      });
      toast.success('บันทึกการตั้งค่าแล้ว');
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) setErrors(err.details ?? {});
      else if (err instanceof ApiError && err.status === 409) {
        toast.error('มีผู้อื่นแก้การตั้งค่าหลังจากที่คุณเปิดหน้านี้ — โหลดค่าล่าสุดแล้ว กรุณาแก้อีกครั้ง');
        router.refresh();
      } else toast.error(err instanceof ApiError ? err.message : th.errors.unexpected);
    } finally {
      setBusy(false);
    }
  };

  const logo = async (file: File | null) => {
    setBusy(true);
    try {
      if (file) {
        const form = new FormData();
        form.set('file', file);
        await apiFetch('/api/v1/settings/logo', { method: 'POST', body: form });
      } else {
        await apiFetch('/api/v1/settings/logo', { method: 'DELETE' });
      }
      toast.success(file ? 'อัปโหลดโลโก้แล้ว' : 'ลบโลโก้แล้ว');
      router.refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : th.errors.unexpected);
    } finally {
      setBusy(false);
    }
  };

  const scale = v['scoring.defaultRatingScale'];
  return (
    <div className="grid gap-4 pb-24">
      <Card>
        <CardHeader>
          <CardTitle>องค์กร</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Field id="company-name" label="ชื่อบริษัท" error={errors['company.name']}>
            <Input
              id="company-name"
              value={v['company.name']}
              disabled={disabled}
              onChange={(e) => set('company.name', e.target.value)}
            />
          </Field>
          <Field label="โลโก้" hint="JPEG, PNG หรือ WebP ไม่เกิน 2 MB — แสดงที่แถบเมนูด้านซ้าย">
            <div className="flex flex-wrap items-center gap-3">
              {view.values['company.logoPath'] ? (
                // eslint-disable-next-line @next/next/no-img-element -- served by an authenticated route handler
                <img
                  src={`/api/v1/settings/logo?v=${encodeURIComponent(view.values['company.logoPath'])}`}
                  alt="โลโก้บริษัท"
                  className="h-12 w-auto rounded border bg-white object-contain p-1"
                />
              ) : (
                <span className="text-sm text-muted-foreground">ยังไม่มีโลโก้</span>
              )}
              {canEdit && (
                <>
                  <Button asChild variant="outline" size="sm" className="min-h-9">
                    <label>
                      <ImageUp />
                      เลือกไฟล์
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        disabled={busy}
                        onChange={(e) =>
                          void logo(e.target.files?.[0] ?? null).finally(
                            () => (e.target.value = ''),
                          )
                        }
                      />
                    </label>
                  </Button>
                  {view.values['company.logoPath'] && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => void logo(null)}
                    >
                      <Trash2 />
                      ลบโลโก้
                    </Button>
                  )}
                </>
              )}
            </div>
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>ภาษาและเวลา</CardTitle>
          <CardDescription>
            ในเวอร์ชันนี้ระบบใช้ภาษาไทย เวลาไทย และวันที่แบบ พ.ศ. ทุกหน้าจอ (แก้ไขไม่ได้)
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm">
          <p>
            Timezone: <span className="font-medium">{v['locale.timezone']}</span>
          </p>
          <p>
            รูปแบบวันที่: <span className="font-medium">วัน/เดือน/ปี พ.ศ. (เช่น 01/12/2569)</span>
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>คะแนน</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Field
            label="จำนวนทศนิยม"
            hint="มีผลกับการส่งแบบประเมินครั้งถัดไป ผลที่ส่งแล้วไม่ถูกคำนวณใหม่"
            error={errors['scoring.decimalPrecision']}
          >
            <Select
              value={String(v['scoring.decimalPrecision'])}
              disabled={disabled}
              onValueChange={(x) => set('scoring.decimalPrecision', Number(x))}
            >
              <SelectTrigger className="w-40" aria-label="จำนวนทศนิยม">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[0, 1, 2, 3, 4].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n} ตำแหน่ง
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field
            label="ระดับคะแนนเริ่มต้นของคำถามแบบ Rating"
            hint="ใช้เป็นค่าเริ่มต้นเมื่อสร้างคำถามใหม่ใน Question Bank"
            error={errors['scoring.defaultRatingScale']}
          >
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-muted">
                  <tr>
                    <th className="w-20 px-2 py-1.5 text-left font-medium">ระดับ</th>
                    <th className="px-2 py-1.5 text-left font-medium">คำอธิบาย</th>
                    <th className="w-24 px-2 py-1.5 text-left font-medium">คะแนน</th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody>
                  {scale.map((r, i) => {
                    const update = (patch: Partial<(typeof scale)[number]>) =>
                      set(
                        'scoring.defaultRatingScale',
                        scale.map((x, j) => (j === i ? { ...x, ...patch } : x)),
                      );
                    return (
                      <tr key={i} className="border-t">
                        <td className="px-2 py-1">
                          <Input
                            aria-label={`ระดับ แถว ${i + 1}`}
                            type="number"
                            value={r.level}
                            disabled={disabled}
                            onChange={(e) => update({ level: Number(e.target.value) })}
                          />
                        </td>
                        <td className="px-2 py-1">
                          <Input
                            aria-label={`คำอธิบาย แถว ${i + 1}`}
                            value={r.description}
                            disabled={disabled}
                            onChange={(e) => update({ description: e.target.value })}
                          />
                        </td>
                        <td className="px-2 py-1">
                          <Input
                            aria-label={`คะแนน แถว ${i + 1}`}
                            inputMode="decimal"
                            value={r.score}
                            disabled={disabled}
                            onChange={(e) => update({ score: e.target.value })}
                          />
                        </td>
                        <td className="px-1 py-1">
                          {canEdit && scale.length > 2 && (
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`ลบแถว ${i + 1}`}
                              disabled={busy}
                              onClick={() =>
                                set(
                                  'scoring.defaultRatingScale',
                                  scale.filter((_, j) => j !== i),
                                )
                              }
                            >
                              <Trash2 />
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {canEdit && (
              <Button
                variant="outline"
                size="sm"
                className="w-fit"
                disabled={busy}
                onClick={() =>
                  set('scoring.defaultRatingScale', [
                    ...scale,
                    { level: (scale.at(-1)?.level ?? 0) + 1, description: '', score: '' },
                  ])
                }
              >
                <Plus />
                เพิ่มระดับ
              </Button>
            )}
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>การประเมิน</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2">
          <Toggle
            id="score-visible"
            label="ผู้ประเมินเห็นคะแนนและเกรด (ค่าเริ่มต้นของรอบใหม่)"
            checked={v['evaluation.scoreVisibleToEvaluator']}
            disabled={disabled}
            onChange={(x) => set('evaluation.scoreVisibleToEvaluator', x)}
          />
          <p className="pt-2 text-sm font-medium">ช่องสรุปที่บังคับกรอกก่อนส่ง</p>
          {SUMMARY.map(([k, label]) => (
            <Toggle
              key={k}
              id={`require-${k}`}
              label={label}
              checked={v['evaluation.requireSummaryFields'][k]}
              disabled={disabled}
              onChange={(x) =>
                set('evaluation.requireSummaryFields', {
                  ...v['evaluation.requireSummaryFields'],
                  [k]: x,
                })
              }
            />
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Workflow</CardTitle>
        </CardHeader>
        <CardContent>
          <Toggle
            id="self-approval"
            label="อนุญาตให้ผู้ประเมินเป็นผู้อนุมัติของงานเดียวกัน"
            checked={v['workflow.allowSelfApproval']}
            disabled={disabled}
            onChange={(x) => set('workflow.allowSelfApproval', x)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>ความปลอดภัย</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field
            id="session-hours"
            label="อายุการเข้าสู่ระบบ (ชั่วโมง)"
            hint="1–24 ชั่วโมง"
            error={errors['auth.sessionHours']}
          >
            <Input
              id="session-hours"
              type="number"
              min={1}
              max={24}
              value={v['auth.sessionHours']}
              disabled={disabled}
              onChange={(e) => set('auth.sessionHours', Number(e.target.value))}
            />
          </Field>
          <Field
            id="password-min"
            label="ความยาวรหัสผ่านขั้นต่ำ"
            hint="อย่างน้อย 10 ตัวอักษร"
            error={errors['auth.passwordMinLength']}
          >
            <Input
              id="password-min"
              type="number"
              min={10}
              max={128}
              value={v['auth.passwordMinLength']}
              disabled={disabled}
              onChange={(e) => set('auth.passwordMinLength', Number(e.target.value))}
            />
          </Field>
        </CardContent>
      </Card>

      {canEdit && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 backdrop-blur md:left-(--sidebar-width)">
          <div className="mx-auto flex max-w-3xl items-center justify-end gap-3 px-4 py-3">
            <span className="text-sm text-muted-foreground">
              {changed.length ? `แก้ไข ${changed.length} รายการ` : 'ยังไม่มีการแก้ไข'}
            </span>
            <Button
              className="min-h-11"
              disabled={busy || changed.length === 0}
              onClick={() => void save()}
            >
              {busy ? <Loader2 className="animate-spin" /> : <Save />}
              บันทึก
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
