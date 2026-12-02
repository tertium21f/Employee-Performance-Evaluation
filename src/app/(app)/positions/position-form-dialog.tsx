'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import type { PositionItem } from '@/modules/organization/positions';

export interface Option {
  id: string;
  name: string;
}
const ALL = '__all__';

export function PositionFormDialog({
  position,
  departments,
  onClose,
  onSaved,
}: {
  position: PositionItem | null;
  departments: Option[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [code, setCode] = useState(position?.code ?? '');
  const [name, setName] = useState(position?.name ?? '');
  const [departmentId, setDepartmentId] = useState(position?.departmentId ?? ALL);
  const [sortOrder, setSortOrder] = useState(String(position?.sortOrder ?? 0));
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage(null);
    const body = {
      code,
      name,
      departmentId: departmentId === ALL ? null : departmentId,
      sortOrder: Number(sortOrder) || 0,
    };
    try {
      if (position) {
        await apiFetch(`/api/v1/positions/${position.id}`, {
          method: 'PATCH',
          json: { ...body, version: position.version },
        });
      } else {
        await apiFetch('/api/v1/positions', { method: 'POST', json: body });
      }
      toast.success(th.common.saved);
      onSaved();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.details ?? {});
        setMessage(err.message);
      } else setMessage(th.errors.unexpected);
    } finally {
      setBusy(false);
    }
  };
  const fieldError = (k: string) =>
    errors[k]?.[0] ? <p className="text-sm text-destructive">{errors[k]?.[0]}</p> : null;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{position ? `แก้ไขตำแหน่ง ${position.name}` : 'เพิ่มตำแหน่ง'}</DialogTitle>
            <DialogDescription>
              เลือก &quot;ทุกแผนก&quot; สำหรับตำแหน่งที่ใช้ร่วมกันหลายแผนก
            </DialogDescription>
          </DialogHeader>
          {message && (
            <p className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">{message}</p>
          )}
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="pos-code">รหัส</Label>
              <Input id="pos-code" value={code} onChange={(e) => setCode(e.target.value)} />
              {fieldError('code')}
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="pos-name">ชื่อตำแหน่ง</Label>
              <Input id="pos-name" value={name} onChange={(e) => setName(e.target.value)} />
              {fieldError('name')}
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="grid gap-2 sm:col-span-2">
              <Label>แผนก</Label>
              <Select value={departmentId} onValueChange={setDepartmentId}>
                <SelectTrigger aria-label="แผนก">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>ทุกแผนก</SelectItem>
                  {departments.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {fieldError('departmentId')}
            </div>
            <div className="grid gap-2">
              <Label htmlFor="pos-sort">ลำดับการแสดง</Label>
              <Input
                id="pos-sort"
                inputMode="numeric"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {th.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {th.common.save}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
