'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, X } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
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
import type { UserListItem } from '@/modules/users/service';

export interface Option {
  id: string;
  name: string;
}
interface EmployeeOption {
  id: string;
  employeeCode: string;
  name: string;
  linkedUserId: string | null;
}

const schema = z
  .object({
    username: z.string(),
    displayName: z.string().trim().min(1, 'กรุณากรอกชื่อที่แสดง'),
    email: z.union([z.literal(''), z.email('อีเมลไม่ถูกต้อง')]),
    password: z.string(),
    roleIds: z.array(z.string()).min(1, 'ต้องเลือกอย่างน้อย 1 บทบาท'),
    dataScope: z.enum(['ALL', 'DEPARTMENTS', 'ASSIGNED']),
    departmentIds: z.array(z.string()),
    employee: z.object({ id: z.string(), label: z.string() }).nullable(),
  })
  .refine((v) => v.dataScope !== 'DEPARTMENTS' || v.departmentIds.length > 0, {
    path: ['departmentIds'],
    message: 'ต้องเลือกแผนกอย่างน้อย 1 แผนก',
  });
type FormValues = z.infer<typeof schema>;

export function UserFormDialog({
  user,
  roles,
  departments,
  onClose,
  onSaved,
}: {
  user: UserListItem | null;
  roles: Option[];
  departments: Option[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const isNew = user === null;
  const [serverError, setServerError] = useState<string | null>(null);
  const [empQuery, setEmpQuery] = useState('');
  const [empResults, setEmpResults] = useState<EmployeeOption[]>([]);
  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      username: user?.username ?? '',
      displayName: user?.displayName ?? '',
      email: user?.email ?? '',
      password: '',
      roleIds: user?.roles.map((r) => r.id) ?? [],
      dataScope: user?.dataScope ?? 'ASSIGNED',
      departmentIds: user?.departmentIds ?? [],
      employee: user?.employee
        ? { id: user.employee.id, label: `${user.employee.employeeCode} ${user.employee.name}` }
        : null,
    },
  });
  const dataScope = useWatch({ control, name: 'dataScope' });
  const employee = useWatch({ control, name: 'employee' });

  const searchEmployees = async (q: string) => {
    setEmpQuery(q);
    if (q.trim().length < 1) return setEmpResults([]);
    try {
      const res = await apiFetch<{ data: EmployeeOption[] }>(
        `/api/v1/lookups/employees?q=${encodeURIComponent(q)}`,
      );
      setEmpResults(res.data);
    } catch {
      setEmpResults([]);
    }
  };

  const onSubmit = handleSubmit(async (v) => {
    setServerError(null);
    const common = {
      displayName: v.displayName,
      email: v.email || null,
      employeeId: v.employee?.id ?? null,
      roleIds: v.roleIds,
      dataScope: v.dataScope,
      departmentIds: v.dataScope === 'DEPARTMENTS' ? v.departmentIds : [],
    };
    try {
      if (isNew) {
        await apiFetch('/api/v1/users', {
          method: 'POST',
          json: { ...common, username: v.username, password: v.password },
        });
      } else {
        await apiFetch(`/api/v1/users/${user.id}`, {
          method: 'PATCH',
          json: { ...common, version: user.version },
        });
      }
      toast.success(th.common.saved);
      onSaved();
    } catch (e) {
      if (e instanceof ApiError) {
        for (const [field, messages] of Object.entries(e.details ?? {})) {
          if (field in schema.shape || ['username', 'password'].includes(field)) {
            setError(field as keyof FormValues, { message: messages[0] });
          }
        }
        setServerError(e.message);
      } else {
        setServerError(th.errors.unexpected);
      }
    }
  });

  const fieldError = (name: keyof FormValues) =>
    errors[name]?.message ? (
      <p className="text-sm text-destructive">{String(errors[name]?.message)}</p>
    ) : null;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={onSubmit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{isNew ? 'เพิ่มผู้ใช้' : `แก้ไขผู้ใช้ ${user.username}`}</DialogTitle>
            <DialogDescription>
              {isNew
                ? 'ผู้ใช้ใหม่ต้องเปลี่ยนรหัสผ่านเมื่อเข้าสู่ระบบครั้งแรก'
                : 'การเปลี่ยนบทบาทจะทำให้ผู้ใช้ต้องเข้าสู่ระบบใหม่'}
            </DialogDescription>
          </DialogHeader>
          {serverError && (
            <p className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">
              {serverError}
            </p>
          )}

          {isNew && (
            <div className="grid gap-2">
              <Label htmlFor="u-username">ชื่อผู้ใช้ (ภาษาอังกฤษ)</Label>
              <Input id="u-username" autoCapitalize="none" {...register('username')} />
              {fieldError('username')}
            </div>
          )}
          <div className="grid gap-2">
            <Label htmlFor="u-display">ชื่อที่แสดง</Label>
            <Input id="u-display" {...register('displayName')} />
            {fieldError('displayName')}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="u-email">อีเมล (ไม่บังคับ)</Label>
            <Input id="u-email" type="email" {...register('email')} />
            {fieldError('email')}
          </div>
          {isNew && (
            <div className="grid gap-2">
              <Label htmlFor="u-password">รหัสผ่านเริ่มต้น</Label>
              <Input
                id="u-password"
                type="password"
                autoComplete="new-password"
                {...register('password')}
              />
              {fieldError('password')}
            </div>
          )}

          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">บทบาท</legend>
            <Controller
              control={control}
              name="roleIds"
              render={({ field }) => (
                <div className="grid gap-2 sm:grid-cols-2">
                  {roles.map((r) => (
                    <label key={r.id} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={field.value.includes(r.id)}
                        onCheckedChange={(c) =>
                          field.onChange(
                            c ? [...field.value, r.id] : field.value.filter((x) => x !== r.id),
                          )
                        }
                      />
                      {r.name}
                    </label>
                  ))}
                </div>
              )}
            />
            {fieldError('roleIds')}
          </fieldset>

          <div className="grid gap-2">
            <Label>ขอบเขตข้อมูล</Label>
            <Controller
              control={control}
              name="dataScope"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger aria-label="ขอบเขตข้อมูล">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ASSIGNED">เฉพาะพนักงานที่ได้รับมอบหมาย</SelectItem>
                    <SelectItem value="DEPARTMENTS">เฉพาะแผนกที่เลือก</SelectItem>
                    <SelectItem value="ALL">ทุกแผนก</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </div>
          {dataScope === 'DEPARTMENTS' && (
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-medium">แผนก</legend>
              <Controller
                control={control}
                name="departmentIds"
                render={({ field }) => (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {departments.map((d) => (
                      <label key={d.id} className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={field.value.includes(d.id)}
                          onCheckedChange={(c) =>
                            field.onChange(
                              c ? [...field.value, d.id] : field.value.filter((x) => x !== d.id),
                            )
                          }
                        />
                        {d.name}
                      </label>
                    ))}
                  </div>
                )}
              />
              {fieldError('departmentIds')}
            </fieldset>
          )}

          <div className="grid gap-2">
            <Label htmlFor="u-employee">ผูกกับพนักงาน (ไม่บังคับ)</Label>
            {employee ? (
              <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                <span>{employee.label}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="นำออก"
                  onClick={() => setValue('employee', null)}
                >
                  <X />
                </Button>
              </div>
            ) : (
              <>
                <Input
                  id="u-employee"
                  placeholder="ค้นหารหัสหรือชื่อพนักงาน"
                  value={empQuery}
                  onChange={(e) => void searchEmployees(e.target.value)}
                />
                {empResults.length > 0 && (
                  <ul className="max-h-40 overflow-y-auto rounded-md border text-sm">
                    {empResults.map((e) => (
                      <li key={e.id}>
                        <button
                          type="button"
                          disabled={!!e.linkedUserId && e.linkedUserId !== user?.id}
                          className="w-full px-3 py-2 text-left hover:bg-muted disabled:opacity-50"
                          onClick={() => {
                            setValue('employee', {
                              id: e.id,
                              label: `${e.employeeCode} ${e.name}`,
                            });
                            setEmpResults([]);
                            setEmpQuery('');
                          }}
                        >
                          {e.employeeCode} {e.name}
                          {e.linkedUserId && e.linkedUserId !== user?.id ? ' (มีบัญชีแล้ว)' : ''}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {th.common.cancel}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="animate-spin" />}
              {th.common.save}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
