'use client';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

export interface PeriodFormState {
  code: string;
  name: string;
  year: string;
  performanceStart: string;
  performanceEnd: string;
  openDate: string;
  dueDate: string;
  approvalDueDate: string;
  description: string;
  scoreVisibility: 'default' | 'show' | 'hide';
}

export const emptyPeriodForm = (): PeriodFormState => {
  const y = new Date().getFullYear();
  return {
    code: '',
    name: '',
    year: String(y),
    performanceStart: `${y}-01-01`,
    performanceEnd: `${y}-12-31`,
    openDate: '',
    dueDate: '',
    approvalDueDate: '',
    description: '',
    scoreVisibility: 'default',
  };
};

export const periodBody = (f: PeriodFormState) => ({
  code: f.code,
  name: f.name,
  year: Number(f.year),
  performanceStart: f.performanceStart,
  performanceEnd: f.performanceEnd,
  openDate: f.openDate,
  dueDate: f.dueDate,
  approvalDueDate: f.approvalDueDate,
  description: f.description || null,
  scoreVisibleToEvaluator: f.scoreVisibility === 'default' ? null : f.scoreVisibility === 'show',
});

const DATES = [
  ['performanceStart', 'เริ่มช่วงที่ประเมิน'],
  ['performanceEnd', 'สิ้นสุดช่วงที่ประเมิน'],
  ['openDate', 'วันเปิดประเมิน'],
  ['dueDate', 'กำหนดส่งแบบประเมิน'],
  ['approvalDueDate', 'กำหนดอนุมัติ'],
] as const;

/** Period fields; `locked` lists the fields that cannot change in the current status. */
export function PeriodFields({
  value,
  onChange,
  errors,
  locked = new Set(),
}: {
  value: PeriodFormState;
  onChange: (v: PeriodFormState) => void;
  errors: Record<string, string[]>;
  locked?: Set<string>;
}) {
  const set = (patch: Partial<PeriodFormState>) => onChange({ ...value, ...patch });
  const err = (k: string) =>
    errors[k]?.[0] && <p className="text-sm text-destructive">{errors[k][0]}</p>;
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-[12rem_1fr_7rem]">
        <div className="grid gap-2">
          <Label htmlFor="p-code">รหัส</Label>
          <Input
            id="p-code"
            value={value.code}
            disabled={locked.has('code')}
            onChange={(e) => set({ code: e.target.value })}
          />
          {err('code')}
        </div>
        <div className="grid gap-2">
          <Label htmlFor="p-name">ชื่อรอบการประเมิน</Label>
          <Input
            id="p-name"
            value={value.name}
            disabled={locked.has('name')}
            onChange={(e) => set({ name: e.target.value })}
          />
          {err('name')}
        </div>
        <div className="grid gap-2">
          <Label htmlFor="p-year">ปี (ค.ศ.)</Label>
          <Input
            id="p-year"
            inputMode="numeric"
            value={value.year}
            disabled={locked.has('year')}
            onChange={(e) => set({ year: e.target.value })}
          />
          {err('year')}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {DATES.map(([k, label]) => (
          <div key={k} className="grid content-start gap-2">
            <Label htmlFor={`p-${k}`}>{label}</Label>
            <Input
              id={`p-${k}`}
              type="date"
              value={value[k]}
              disabled={locked.has(k)}
              aria-invalid={!!errors[k]}
              onChange={(e) => set({ [k]: e.target.value })}
            />
            {err(k)}
          </div>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_16rem]">
        <div className="grid gap-2">
          <Label htmlFor="p-desc">คำอธิบาย (ไม่บังคับ)</Label>
          <Textarea
            id="p-desc"
            rows={2}
            value={value.description}
            disabled={locked.has('description')}
            onChange={(e) => set({ description: e.target.value })}
          />
        </div>
        <div className="grid content-start gap-2">
          <Label>การแสดงคะแนนให้ผู้ประเมิน</Label>
          <Select
            value={value.scoreVisibility}
            disabled={locked.has('scoreVisibleToEvaluator')}
            onValueChange={(v) => set({ scoreVisibility: v as PeriodFormState['scoreVisibility'] })}
          >
            <SelectTrigger aria-label="การแสดงคะแนนให้ผู้ประเมิน" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="default">ตามค่าระบบ</SelectItem>
              <SelectItem value="show">แสดงคะแนน</SelectItem>
              <SelectItem value="hide">ไม่แสดงคะแนน</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
}
