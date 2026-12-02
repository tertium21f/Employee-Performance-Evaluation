'use client';

import { Archive, CalendarPlus, ListChecks, Loader2, Lock, RotateCcw, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmAction } from '@/components/confirm-action';
import { ReasonDialog } from '@/components/reason-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { Textarea } from '@/components/ui/textarea';
import { ApiError, apiFetch } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';
import type { PeriodDetail } from '@/modules/periods/periods';
import { PeriodFields, periodBody, type PeriodFormState } from '../period-fields';

const ALL_FIELDS = [
  'code',
  'year',
  'performanceStart',
  'performanceEnd',
  'openDate',
  'dueDate',
  'approvalDueDate',
];

export function PeriodInfo({
  period: p,
  canEdit,
  canManage,
  canDelete,
}: {
  period: PeriodDetail;
  canEdit: boolean;
  canManage: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const readOnly = p.status === 'CLOSED' || p.status === 'ARCHIVED' || !canEdit;
  const [form, setForm] = useState<PeriodFormState>({
    code: p.code,
    name: p.name,
    year: String(p.year),
    performanceStart: p.performanceStart,
    performanceEnd: p.performanceEnd,
    openDate: p.openDate,
    dueDate: p.dueDate,
    approvalDueDate: p.approvalDueDate,
    description: p.description ?? '',
    scoreVisibility:
      p.scoreVisibleToEvaluator === null ? 'default' : p.scoreVisibleToEvaluator ? 'show' : 'hide',
  });
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<'close' | 'archive' | 'delete' | 'reopen' | 'extend' | null>(
    null,
  );
  const [extend, setExtend] = useState({
    dueDate: p.dueDate,
    approvalDueDate: p.approvalDueDate,
    reason: '',
  });
  const locked = new Set(
    readOnly
      ? [...ALL_FIELDS, 'name', 'description', 'scoreVisibleToEvaluator']
      : p.status === 'OPEN'
        ? ALL_FIELDS
        : [],
  );

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErrors({});
    try {
      await fn();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.details ?? {});
        toast.error(err.message);
        if (err.code === 'VERSION_CONFLICT') router.refresh();
      } else toast.error(th.errors.unexpected);
    } finally {
      setBusy(false);
    }
  };
  const post = (action: string, json: Record<string, unknown>, done: string) =>
    run(async () => {
      await apiFetch(`/api/v1/periods/${p.id}/${action}`, {
        method: 'POST',
        json: { version: p.version, ...json },
      });
      setDialog(null);
      toast.success(done);
      router.refresh();
    });
  const save = () =>
    run(async () => {
      const body = periodBody(form);
      const json =
        p.status === 'OPEN'
          ? {
              name: body.name,
              description: body.description,
              scoreVisibleToEvaluator: body.scoreVisibleToEvaluator,
            }
          : body;
      await apiFetch(`/api/v1/periods/${p.id}`, {
        method: 'PATCH',
        json: { version: p.version, ...json },
      });
      toast.success(th.common.saved);
      router.refresh();
    });

  return (
    <div className="grid gap-4">
      {(p.status === 'CLOSED' || p.status === 'ARCHIVED') && (
        <Alert>
          <Lock />
          <AlertDescription>
            รอบนี้ปิดแล้ว ดูได้อย่างเดียว{p.status === 'CLOSED' ? ' (เปิดกลับได้โดยระบุเหตุผล)' : ''}
          </AlertDescription>
        </Alert>
      )}
      <Card>
        <CardHeader>
          <CardTitle>ข้อมูลรอบ</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          {p.status === 'OPEN' && (
            <p className="text-sm text-muted-foreground">
              รอบเปิดแล้ว: แก้ได้เฉพาะชื่อ คำอธิบาย และการแสดงคะแนน — เลื่อนกำหนดส่งด้วยปุ่ม “ขยายกำหนดเวลา”
            </p>
          )}
          <PeriodFields value={form} onChange={setForm} errors={errors} locked={locked} />
          <div className="flex flex-wrap gap-2">
            {!readOnly && (
              <Button disabled={busy} onClick={() => void save()}>
                {busy && <Loader2 className="animate-spin" />}
                {th.common.save}
              </Button>
            )}
            {canManage && p.status === 'DRAFT' && (
              <Button asChild variant="outline">
                <Link href={`/periods/${p.id}?tab=readiness`}>
                  <ListChecks />
                  ตรวจความพร้อมและเปิดรอบ
                </Link>
              </Button>
            )}
            {canManage && p.status === 'OPEN' && (
              <>
                <Button variant="outline" disabled={busy} onClick={() => setDialog('extend')}>
                  <CalendarPlus />
                  ขยายกำหนดเวลา
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => setDialog('close')}>
                  <Lock />
                  ปิดรอบ
                </Button>
              </>
            )}
            {canManage && p.status === 'CLOSED' && (
              <>
                <Button variant="outline" disabled={busy} onClick={() => setDialog('reopen')}>
                  <RotateCcw />
                  เปิดรอบกลับ
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => setDialog('archive')}>
                  <Archive />
                  เก็บถาวร
                </Button>
              </>
            )}
            {canDelete && p.status === 'DRAFT' && (
              <Button
                variant="outline"
                disabled={busy || p.assignmentCount > 0}
                onClick={() => setDialog('delete')}
              >
                <Trash2 />
                ลบรอบ
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <ConfirmAction
        open={dialog === 'close' || dialog === 'archive' || dialog === 'delete'}
        onOpenChange={(o) => !o && setDialog(null)}
        title={
          dialog === 'close'
            ? 'ปิดรอบการประเมิน?'
            : dialog === 'archive'
              ? 'เก็บถาวรรอบนี้?'
              : 'ลบรอบการประเมิน?'
        }
        description={
          dialog === 'close'
            ? 'หลังปิดรอบ ข้อมูลทั้งหมดของรอบนี้จะเป็นแบบอ่านอย่างเดียว'
            : dialog === 'archive'
              ? 'รอบที่เก็บถาวรแล้วเปิดกลับไม่ได้'
              : 'รอบร่างนี้จะถูกลบพร้อม Template Rules และรายชื่อผู้เข้าร่วม'
        }
        onConfirm={() => {
          if (dialog === 'close') void post('close', {}, 'ปิดรอบแล้ว');
          else if (dialog === 'archive') void post('archive', {}, 'เก็บถาวรแล้ว');
          else
            void run(async () => {
              await apiFetch(`/api/v1/periods/${p.id}`, { method: 'DELETE' });
              toast.success('ลบรอบแล้ว');
              router.push('/periods');
            });
        }}
      />
      <ReasonDialog
        open={dialog === 'reopen'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="เปิดรอบกลับ"
        description="ระบุเหตุผลที่ต้องเปิดรอบที่ปิดแล้ว (บันทึกใน Audit Log)"
        confirmLabel="เปิดรอบกลับ"
        onConfirm={(reason) => post('reopen', { reason }, 'เปิดรอบกลับแล้ว')}
      />
      <Dialog open={dialog === 'extend'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <form
            className="grid gap-4"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void post('extend', extend, 'ขยายกำหนดเวลาแล้ว');
            }}
          >
            <DialogHeader>
              <DialogTitle>ขยายกำหนดเวลา</DialogTitle>
              <DialogDescription>
                กำหนดส่งของผู้ประเมินที่ยังไม่ถึงวันใหม่จะถูกเลื่อนตาม (บันทึกใน Audit Log)
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 sm:grid-cols-2">
              {(
                [
                  ['dueDate', 'กำหนดส่งใหม่'],
                  ['approvalDueDate', 'กำหนดอนุมัติใหม่'],
                ] as const
              ).map(([k, label]) => (
                <div key={k} className="grid content-start gap-2">
                  <Label htmlFor={`x-${k}`}>{label}</Label>
                  <Input
                    id={`x-${k}`}
                    type="date"
                    value={extend[k]}
                    onChange={(e) => setExtend({ ...extend, [k]: e.target.value })}
                  />
                  {errors[k]?.[0] && <p className="text-sm text-destructive">{errors[k][0]}</p>}
                </div>
              ))}
            </div>
            <div className="grid gap-2">
              <Label htmlFor="x-reason">เหตุผล</Label>
              <Textarea
                id="x-reason"
                rows={2}
                value={extend.reason}
                onChange={(e) => setExtend({ ...extend, reason: e.target.value })}
              />
              {errors.reason?.[0] && <p className="text-sm text-destructive">{errors.reason[0]}</p>}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialog(null)}>
                {th.common.cancel}
              </Button>
              <Button type="submit" disabled={busy}>
                ขยายกำหนดเวลา
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
