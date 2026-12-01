'use client';

import { Plus, UserMinus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { EmployeePicker, type PickedEmployee } from '@/components/employee-picker';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ApiError, apiFetch } from '@/lib/api-client';
import { bangkokDateOf, formatThaiDate } from '@/lib/dates';
import { th } from '@/lib/i18n/th';
import type { EmployeeDetail } from '@/modules/organization/employees';
import type { SupervisorLink } from '@/modules/organization/supervisors';

export function SupervisorsPanel({
  employee,
  history,
  canEdit,
}: {
  employee: EmployeeDetail;
  history: SupervisorLink[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [primary, setPrimary] = useState<PickedEmployee | null>(null);
  const [extra, setExtra] = useState<PickedEmployee | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const call = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      toast.success(th.common.saved);
      setPrimary(null);
      setExtra(null);
      setReason('');
      router.refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : th.errors.unexpected);
    } finally {
      setBusy(false);
    }
  };
  const assign = (supervisorEmployeeId: string | null, isPrimary: boolean) =>
    call(() =>
      apiFetch(`/api/v1/employees/${employee.id}/supervisors`, {
        method: 'POST',
        json: { supervisorEmployeeId, isPrimary, reason: reason || undefined },
      }),
    );
  const end = (linkId: string) =>
    call(() =>
      apiFetch(`/api/v1/employees/${employee.id}/supervisors/${linkId}`, { method: 'DELETE' }),
    );

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>หัวหน้าหลัก</CardTitle>
          <CardDescription>ใช้เป็นผู้ประเมินเริ่มต้นเมื่อมอบหมายการประเมิน</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <p className="text-sm">
            ปัจจุบัน:{' '}
            <span className="font-medium">
              {employee.primarySupervisor
                ? `${employee.primarySupervisor.employeeCode} ${employee.primarySupervisor.name}`
                : 'ยังไม่กำหนด'}
            </span>
          </p>
          {canEdit && (
            <>
              <div className="grid gap-2">
                <Label htmlFor="primary-picker">เปลี่ยนเป็น</Label>
                <EmployeePicker
                  id="primary-picker"
                  value={primary}
                  onChange={setPrimary}
                  excludeId={employee.id}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="sup-reason">เหตุผล (ไม่บังคับ)</Label>
                <Input id="sup-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={!primary || busy}
                  onClick={() => primary && assign(primary.id, true)}
                >
                  บันทึกหัวหน้าหลัก
                </Button>
                {employee.primarySupervisor && (
                  <Button variant="outline" disabled={busy} onClick={() => assign(null, true)}>
                    ยกเลิกหัวหน้าหลัก
                  </Button>
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>หัวหน้าเพิ่มเติม</CardTitle>
          <CardDescription>ไม่บังคับ — สำหรับการประเมินหลายคนในอนาคต</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {employee.additionalSupervisors.length === 0 && (
            <p className="text-sm text-muted-foreground">ไม่มี</p>
          )}
          {employee.additionalSupervisors.map((s) => (
            <div
              key={s.linkId}
              className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"
            >
              <span>
                {s.employeeCode} {s.name}
              </span>
              {canEdit && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`สิ้นสุด ${s.name}`}
                  disabled={busy}
                  onClick={() => end(s.linkId)}
                >
                  <UserMinus />
                </Button>
              )}
            </div>
          ))}
          {canEdit && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
              <div className="flex-1">
                <EmployeePicker
                  id="extra-picker"
                  value={extra}
                  onChange={setExtra}
                  excludeId={employee.id}
                />
              </div>
              <Button
                variant="outline"
                disabled={!extra || busy}
                onClick={() => extra && assign(extra.id, false)}
              >
                <Plus />
                เพิ่ม
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>ประวัติหัวหน้างาน</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>หัวหน้างาน</TableHead>
                <TableHead>ประเภท</TableHead>
                <TableHead>ตั้งแต่</TableHead>
                <TableHead>ถึง</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {history.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="text-center text-muted-foreground">
                    {th.common.empty}
                  </TableCell>
                </TableRow>
              ) : (
                history.map((h) => (
                  <TableRow key={h.id}>
                    <TableCell>
                      {h.supervisor.employeeCode} {h.supervisor.name}
                    </TableCell>
                    <TableCell>
                      {h.isPrimary ? (
                        <Badge variant="secondary">หลัก</Badge>
                      ) : (
                        <Badge variant="outline">เพิ่มเติม</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      {formatThaiDate(bangkokDateOf(new Date(h.effectiveFrom)))}
                    </TableCell>
                    <TableCell>
                      {h.effectiveTo
                        ? formatThaiDate(bangkokDateOf(new Date(h.effectiveTo)))
                        : 'ปัจจุบัน'}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
