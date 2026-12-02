'use client';

import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { EVALUATION_STATUS_LABEL } from '@/modules/periods/labels';
import type { FilterOptions } from '@/modules/reports/facts';

const ALL = '__all';

function Pick({
  label,
  value,
  all,
  options,
  onChange,
  wide,
}: {
  wide?: boolean;
  label: string;
  value: string | undefined;
  all: string;
  options: { value: string; label: string }[];
  onChange: (v: string | undefined) => void;
}) {
  return (
    <Select value={value ?? ALL} onValueChange={(v) => onChange(v === ALL ? undefined : v)}>
      <SelectTrigger className={wide ? 'w-full md:w-60' : 'w-full md:w-44'} aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{all}</SelectItem>
        {value && !options.some((o) => o.value === value) && (
          // a value from the URL that is not among the viewer's choices: show it so it can be cleared
          <SelectItem value={value}>(ไม่อยู่ในสิทธิ์ของคุณ)</SelectItem>
        )}
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * Filters shared by the dashboard and every report; values live in the URL. A select with one
 * choice is hidden — unless the URL already filters on it, so the user can see and clear it.
 */
export function ReportFilters({
  options,
  query,
  onChange,
  periodAllValue,
  hidePeriod,
  showApprovedOnly = true,
}: {
  options: FilterOptions;
  query: Record<string, string | undefined>;
  onChange: (patch: Record<string, string | undefined>) => void;
  /** value meaning "every period" (dashboard: 'all'; reports: no value). */
  periodAllValue?: string;
  hidePeriod?: boolean;
  showApprovedOnly?: boolean;
}) {
  const statuses = Object.entries(EVALUATION_STATUS_LABEL).filter(([k]) => k !== 'CANCELLED');
  return (
    <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center">
      {!hidePeriod && (
        <Pick
          wide
          label="รอบการประเมิน"
          value={query.periodId === periodAllValue && periodAllValue ? undefined : query.periodId}
          all="ทุกรอบ"
          options={options.periods.map((p) => ({ value: p.id, label: p.name }))}
          onChange={(periodId) => onChange({ periodId: periodId ?? periodAllValue })}
        />
      )}
      {(options.years.length > 1 || !!query.year) && (
        <Pick
          label="ปี"
          value={query.year}
          all="ทุกปี"
          options={options.years.map((y) => ({ value: String(y), label: String(y + 543) }))}
          onChange={(year) => onChange({ year })}
        />
      )}
      {(options.departments.length > 1 || !!query.departmentId) && (
        <Pick
          label="แผนก"
          value={query.departmentId}
          all="ทุกแผนก"
          options={options.departments.map((d) => ({ value: d.id, label: d.name }))}
          onChange={(departmentId) => onChange({ departmentId })}
        />
      )}
      {(options.positions.length > 1 || !!query.positionId) && (
        <Pick
          label="ตำแหน่ง"
          value={query.positionId}
          all="ทุกตำแหน่ง"
          options={options.positions.map((d) => ({ value: d.id, label: d.name }))}
          onChange={(positionId) => onChange({ positionId })}
        />
      )}
      {(options.evaluators.length > 1 || !!query.evaluatorUserId) && (
        <Pick
          label="ผู้ประเมิน"
          value={query.evaluatorUserId}
          all="ทุกผู้ประเมิน"
          options={options.evaluators.map((d) => ({ value: d.id, label: d.name }))}
          onChange={(evaluatorUserId) => onChange({ evaluatorUserId })}
        />
      )}
      <Pick
        label="สถานะ"
        value={query.status}
        all="ทุกสถานะ"
        options={statuses.map(([value, label]) => ({ value, label }))}
        onChange={(status) => onChange({ status })}
      />
      {showApprovedOnly && (
        <div className="flex min-h-9 items-center gap-2">
          <Switch
            id="approved-only"
            checked={query.approvedOnly === 'true'}
            onCheckedChange={(v) => onChange({ approvedOnly: v ? 'true' : undefined })}
          />
          <Label htmlFor="approved-only" className="text-sm font-normal">
            คะแนนเฉพาะที่อนุมัติแล้ว
          </Label>
        </div>
      )}
    </div>
  );
}

export const basisText = (basis: 'SCORED' | 'APPROVED') =>
  basis === 'APPROVED'
    ? 'คะแนนและเกรดจากแบบประเมินที่อนุมัติแล้วเท่านั้น'
    : 'คะแนนและเกรดจากแบบประเมินที่ส่งแล้ว (รวมที่รออนุมัติ)';
