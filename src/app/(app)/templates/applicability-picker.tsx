'use client';

import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import type { OrgOption, PositionOption } from './org-options';

const toggle = (list: string[], id: string, on: boolean) =>
  on ? [...new Set([...list, id])] : list.filter((x) => x !== id);

/**
 * Departments/positions a template is meant for (used to suggest templates when setting up a period).
 * Unticking a department also drops its positions, so hidden selections are never saved.
 */
export function ApplicabilityPicker({
  departments,
  positions,
  departmentIds,
  positionIds,
  onChange,
  disabled,
}: {
  departments: OrgOption[];
  positions: PositionOption[];
  departmentIds: string[];
  positionIds: string[];
  onChange: (v: { departmentIds: string[]; positionIds: string[] }) => void;
  disabled?: boolean;
}) {
  const visible = departmentIds.length
    ? positions.filter((p) => !p.departmentId || departmentIds.includes(p.departmentId))
    : positions;
  const setDepartments = (next: string[]) =>
    onChange({
      departmentIds: next,
      positionIds: next.length
        ? positionIds.filter((id) => {
            const p = positions.find((x) => x.id === id);
            return !p?.departmentId || next.includes(p.departmentId);
          })
        : positionIds,
    });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <fieldset className="grid gap-2" disabled={disabled}>
        <legend className="mb-1 text-sm font-medium">แผนกที่ใช้ (ไม่เลือก = ทุกแผนก)</legend>
        <div className="grid max-h-48 content-start gap-2 overflow-y-auto rounded-md border p-2">
          {departments.map((d) => (
            <Label key={d.id} className="flex items-center gap-2 font-normal">
              <Checkbox
                checked={departmentIds.includes(d.id)}
                onCheckedChange={(c) => setDepartments(toggle(departmentIds, d.id, c === true))}
              />
              {d.name}
            </Label>
          ))}
        </div>
      </fieldset>
      <fieldset className="grid gap-2" disabled={disabled}>
        <legend className="mb-1 text-sm font-medium">ตำแหน่งที่ใช้ (ไม่เลือก = ทุกตำแหน่ง)</legend>
        <div className="grid max-h-48 content-start gap-2 overflow-y-auto rounded-md border p-2">
          {visible.length === 0 && <p className="text-sm text-muted-foreground">ไม่มีตำแหน่ง</p>}
          {visible.map((p) => (
            <Label key={p.id} className="flex items-center gap-2 font-normal">
              <Checkbox
                checked={positionIds.includes(p.id)}
                onCheckedChange={(c) =>
                  onChange({ departmentIds, positionIds: toggle(positionIds, p.id, c === true) })
                }
              />
              {p.name}
            </Label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
