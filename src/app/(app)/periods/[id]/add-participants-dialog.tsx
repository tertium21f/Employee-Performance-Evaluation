'use client';

import { Loader2, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { EmployeePicker, type PickedEmployee } from '@/components/employee-picker';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { ApiError, apiFetch } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';

interface Option {
  id: string;
  name: string;
}
const toggle = (list: string[], id: string, on: boolean) =>
  on ? [...list, id] : list.filter((x) => x !== id);

export function AddParticipantsDialog({
  periodId,
  departments,
  positions,
  onClose,
  onDone,
}: {
  periodId: string;
  departments: Option[];
  positions: Option[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [departmentIds, setDepartmentIds] = useState<string[]>([]);
  const [positionIds, setPositionIds] = useState<string[]>([]);
  const [people, setPeople] = useState<PickedEmployee[]>([]);
  const [allActive, setAllActive] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const empty = !allActive && departmentIds.length + positionIds.length + people.length === 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const { data } = await apiFetch<{ data: { added: number; skipped: number } }>(
        `/api/v1/periods/${periodId}/participants`,
        {
          method: 'POST',
          json: { departmentIds, positionIds, employeeIds: people.map((p) => p.id), allActive },
        },
      );
      toast.success(
        `เพิ่มผู้เข้าร่วม ${data.added} คน${data.skipped ? ` (มีอยู่แล้ว ${data.skipped} คน)` : ''}`,
      );
      onDone();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : th.errors.unexpected);
    } finally {
      setBusy(false);
    }
  };
  const list = (label: string, options: Option[], value: string[], set: (v: string[]) => void) => (
    <fieldset className="grid gap-2" disabled={allActive}>
      <legend className="mb-1 text-sm font-medium">{label}</legend>
      <div className="grid max-h-40 content-start gap-2 overflow-y-auto rounded-md border p-2">
        {options.map((o) => (
          <Label key={o.id} className="flex items-center gap-2 font-normal">
            <Checkbox
              checked={value.includes(o.id)}
              onCheckedChange={(c) => set(toggle(value, o.id, c === true))}
            />
            {o.name}
          </Label>
        ))}
      </div>
    </fieldset>
  );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <form className="grid gap-4" noValidate onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>เพิ่มผู้เข้าร่วม</DialogTitle>
            <DialogDescription>
              เพิ่มเฉพาะพนักงานที่มีสถานะ ACTIVE ในขอบเขตข้อมูลของคุณ คนที่อยู่ในรอบแล้วจะถูกข้าม
            </DialogDescription>
          </DialogHeader>
          {message && (
            <p className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">{message}</p>
          )}
          <Label className="flex items-center gap-2 font-normal">
            <Checkbox checked={allActive} onCheckedChange={(c) => setAllActive(c === true)} />
            พนักงาน ACTIVE ทั้งหมด
          </Label>
          <div className="grid gap-4 sm:grid-cols-2">
            {list('ตามแผนก', departments, departmentIds, setDepartmentIds)}
            {list('ตามตำแหน่ง', positions, positionIds, setPositionIds)}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="add-person">เลือกรายคน</Label>
            <EmployeePicker
              id="add-person"
              value={null}
              onChange={(v) =>
                v && setPeople((ps) => (ps.some((p) => p.id === v.id) ? ps : [...ps, v]))
              }
            />
            <div className="flex flex-wrap gap-1">
              {people.map((p) => (
                <span
                  key={p.id}
                  className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs"
                >
                  {p.label}
                  <button
                    type="button"
                    aria-label={`นำ ${p.label} ออก`}
                    onClick={() => setPeople((ps) => ps.filter((x) => x.id !== p.id))}
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {th.common.cancel}
            </Button>
            <Button type="submit" disabled={busy || empty}>
              {busy && <Loader2 className="animate-spin" />}
              เพิ่ม
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
