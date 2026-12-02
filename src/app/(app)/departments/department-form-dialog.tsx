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
import type { DepartmentItem } from '@/modules/organization/departments';

export interface Option {
  id: string;
  name: string;
}

const NONE = '__none__';

export function DepartmentFormDialog({
  department,
  approvers,
  onClose,
  onSaved,
}: {
  department: DepartmentItem | null;
  approvers: Option[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [code, setCode] = useState(department?.code ?? '');
  const [name, setName] = useState(department?.name ?? '');
  const [sortOrder, setSortOrder] = useState(String(department?.sortOrder ?? 0));
  const [approver, setApprover] = useState(department?.defaultApproverUserId ?? NONE);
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
      sortOrder: Number(sortOrder) || 0,
      defaultApproverUserId: approver === NONE ? null : approver,
    };
    try {
      if (department) {
        await apiFetch(`/api/v1/departments/${department.id}`, {
          method: 'PATCH',
          json: { ...body, version: department.version },
        });
      } else {
        await apiFetch('/api/v1/departments', { method: 'POST', json: body });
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
            <DialogTitle>{department ? `แก้ไขแผนก ${department.name}` : 'เพิ่มแผนก'}</DialogTitle>
            <DialogDescription>รหัสใช้ A-Z, 0-9, - และ _ (ระบบแปลงเป็นตัวพิมพ์ใหญ่ให้)</DialogDescription>
          </DialogHeader>
          {message && (
            <p className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">{message}</p>
          )}
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="dept-code">รหัส</Label>
              <Input id="dept-code" value={code} onChange={(e) => setCode(e.target.value)} />
              {fieldError('code')}
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="dept-name">ชื่อแผนก</Label>
              <Input id="dept-name" value={name} onChange={(e) => setName(e.target.value)} />
              {fieldError('name')}
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="dept-sort">ลำดับการแสดง</Label>
              <Input
                id="dept-sort"
                inputMode="numeric"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
              />
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label>ผู้อนุมัติเริ่มต้น</Label>
              <Select value={approver} onValueChange={setApprover}>
                <SelectTrigger aria-label="ผู้อนุมัติเริ่มต้น">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>ไม่ระบุ</SelectItem>
                  {approvers.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {fieldError('defaultApproverUserId')}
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
