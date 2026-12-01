'use client';

import { Loader2, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmAction } from '@/components/confirm-action';
import { Button } from '@/components/ui/button';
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
import { ApiError, apiFetch } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';
import type { EmployeeDetail } from '@/modules/organization/employees';

export interface OrgOptions {
  departments: { id: string; name: string }[];
  positions: { id: string; name: string; departmentId: string | null }[];
}

type Values = {
  employeeCode: string;
  firstName: string;
  lastName: string;
  nickname: string;
  departmentId: string;
  positionId: string;
  startDate: string;
  endDate: string;
  status: 'ACTIVE' | 'INACTIVE' | 'RESIGNED';
  remarks: string;
};

export function EmployeeForm({
  employee,
  options,
  canEdit,
  canDelete,
}: {
  employee: EmployeeDetail | null;
  options: OrgOptions;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const [v, setV] = useState<Values>({
    employeeCode: employee?.employeeCode ?? '',
    firstName: employee?.firstName ?? '',
    lastName: employee?.lastName ?? '',
    nickname: employee?.nickname ?? '',
    departmentId: employee?.department.id ?? '',
    positionId: employee?.position.id ?? '',
    startDate: employee?.startDate ?? '',
    endDate: employee?.endDate ?? '',
    status: employee?.status ?? 'ACTIVE',
    remarks: employee?.remarks ?? '',
  });
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const readOnly = !!employee && !canEdit;
  const set = <K extends keyof Values>(k: K, value: Values[K]) =>
    setV((prev) => ({ ...prev, [k]: value }));
  const positions = options.positions.filter(
    (p) => !p.departmentId || p.departmentId === v.departmentId,
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage(null);
    const body = {
      ...v,
      endDate: v.endDate || null,
      nickname: v.nickname || null,
      remarks: v.remarks || null,
    };
    try {
      if (employee) {
        await apiFetch(`/api/v1/employees/${employee.id}`, {
          method: 'PATCH',
          json: { ...body, version: employee.version },
        });
        toast.success(th.common.saved);
        router.refresh();
      } else {
        const { id } = await apiFetch<{ id: string }>('/api/v1/employees', {
          method: 'POST',
          json: body,
        });
        toast.success(th.common.saved);
        router.push(`/employees/${id}`);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.details ?? {});
        setMessage(err.message);
        if (err.code === 'VERSION_CONFLICT') router.refresh();
      } else setMessage(th.errors.unexpected);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!employee) return;
    try {
      await apiFetch(`/api/v1/employees/${employee.id}`, { method: 'DELETE' });
      toast.success('ลบพนักงานแล้ว');
      router.push('/employees');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : th.errors.unexpected);
    } finally {
      setConfirmDelete(false);
    }
  };

  const err = (k: string) =>
    errors[k]?.[0] ? <p className="text-sm text-destructive">{errors[k]?.[0]}</p> : null;
  const text = (k: keyof Values, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="grid gap-2">
      <Label htmlFor={`emp-${k}`}>{label}</Label>
      <Input
        id={`emp-${k}`}
        value={v[k]}
        onChange={(e) => set(k, e.target.value as never)}
        disabled={readOnly}
        aria-invalid={!!errors[k]}
        {...props}
      />
      {err(k)}
    </div>
  );

  return (
    <form onSubmit={submit} className="grid max-w-3xl gap-4" noValidate>
      {message && (
        <p className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">{message}</p>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        {text('employeeCode', 'รหัสพนักงาน')}
        {text('firstName', 'ชื่อ')}
        {text('lastName', 'นามสกุล')}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {text('nickname', 'ชื่อเล่น (ไม่บังคับ)')}
        <div className="grid gap-2">
          <Label>แผนก</Label>
          <Select
            value={v.departmentId}
            disabled={readOnly}
            onValueChange={(d) => setV((prev) => ({ ...prev, departmentId: d, positionId: '' }))}
          >
            <SelectTrigger aria-label="แผนก">
              <SelectValue placeholder="เลือกแผนก" />
            </SelectTrigger>
            <SelectContent>
              {options.departments.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {err('departmentId')}
        </div>
        <div className="grid gap-2">
          <Label>ตำแหน่ง</Label>
          <Select
            value={v.positionId}
            disabled={readOnly || !v.departmentId}
            onValueChange={(p) => set('positionId', p)}
          >
            <SelectTrigger aria-label="ตำแหน่ง">
              <SelectValue placeholder="เลือกตำแหน่ง" />
            </SelectTrigger>
            <SelectContent>
              {positions.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {err('positionId')}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {text('startDate', 'วันเริ่มงาน', { type: 'date' })}
        {text('endDate', 'วันสิ้นสุดการทำงาน', { type: 'date' })}
        <div className="grid gap-2">
          <Label>สถานะ</Label>
          <Select
            value={v.status}
            disabled={readOnly}
            onValueChange={(s) => set('status', s as Values['status'])}
          >
            <SelectTrigger aria-label="สถานะ">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ACTIVE">Active</SelectItem>
              <SelectItem value="INACTIVE">Inactive</SelectItem>
              <SelectItem value="RESIGNED">Resigned</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="emp-remarks">หมายเหตุ</Label>
        <Textarea
          id="emp-remarks"
          value={v.remarks}
          disabled={readOnly}
          onChange={(e) => set('remarks', e.target.value)}
        />
      </div>
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy}>
            {busy && <Loader2 className="animate-spin" />}
            {th.common.save}
          </Button>
          {employee && canDelete && (
            <Button type="button" variant="outline" onClick={() => setConfirmDelete(true)}>
              <Trash2 />
              ลบพนักงาน
            </Button>
          )}
        </div>
      )}
      <ConfirmAction
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="ลบพนักงาน?"
        description="ลบได้เฉพาะพนักงานที่ยังไม่มีประวัติการประเมินหรือบัญชีผู้ใช้ หากมีให้เปลี่ยนสถานะเป็น Resigned หรือ Inactive แทน"
        confirmLabel={th.common.delete}
        onConfirm={remove}
      />
    </form>
  );
}
