'use client';

import { Loader2 } from 'lucide-react';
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
import type { ParticipantItem } from '@/modules/periods/setup';
import type { VersionOption } from './rules-editor';

export interface UserOption {
  id: string;
  displayName: string;
  employeeCode?: string | null;
}
export type AssignmentDialogMode =
  | { kind: 'manual'; employee: ParticipantItem }
  | { kind: 'bulk'; employees: ParticipantItem[] }
  | { kind: 'edit'; employee: ParticipantItem };

const DEFAULT = 'default';
const NONE = 'none';

/** Manual, bulk and "change" assignment share one form. */
export function AssignmentDialog({
  periodId,
  mode,
  evaluators,
  approvers,
  versions,
  onClose,
  onDone,
}: {
  periodId: string;
  mode: AssignmentDialogMode;
  evaluators: UserOption[];
  approvers: UserOption[];
  versions: VersionOption[];
  onClose: () => void;
  onDone: () => void;
}) {
  const current = mode.kind === 'edit' ? mode.employee.assignment! : null;
  const [evaluatorUserId, setEvaluator] = useState(current?.evaluatorUserId ?? '');
  const [approver, setApprover] = useState(current ? (current.approverUserId ?? NONE) : DEFAULT);
  const [template, setTemplate] = useState(current?.templateVersionId ?? DEFAULT);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const templateLocked = !!current && current.evaluationStatus !== 'PENDING';
  const evaluatorLocked =
    !!current && !['PENDING', 'IN_PROGRESS', 'RETURNED'].includes(current.evaluationStatus);
  const evaluatorChanged = !!current && evaluatorUserId !== current.evaluatorUserId;
  const reviewHandOver =
    !!current &&
    current.evaluationStatus === 'UNDER_REVIEW' &&
    (approver === NONE ? null : approver) !== current.approverUserId;
  // the current evaluator/approver may no longer be offered (deactivated or role changed): keep them listed
  const evaluatorOptions =
    current && !evaluators.some((u) => u.id === current.evaluatorUserId)
      ? [{ id: current.evaluatorUserId, displayName: current.evaluatorName }, ...evaluators]
      : evaluators;
  const approverOptions =
    current?.approverUserId && !approvers.some((u) => u.id === current.approverUserId)
      ? [{ id: current.approverUserId, displayName: current.approverName ?? '' }, ...approvers]
      : approvers;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage(null);
    const approverUserId = approver === DEFAULT ? undefined : approver === NONE ? null : approver;
    const templateVersionId = template === DEFAULT ? undefined : template;
    try {
      if (mode.kind === 'manual') {
        await apiFetch('/api/v1/assignments', {
          method: 'POST',
          json: {
            periodId,
            employeeId: mode.employee.employeeId,
            evaluatorUserId,
            approverUserId,
            templateVersionId,
          },
        });
      } else if (mode.kind === 'bulk') {
        await apiFetch('/api/v1/assignments/bulk', {
          method: 'POST',
          json: {
            periodId,
            employeeIds: mode.employees.map((x) => x.employeeId),
            evaluatorUserId,
            approverUserId,
            templateVersionId,
          },
        });
      } else {
        await apiFetch(`/api/v1/assignments/${current!.id}`, {
          method: 'PATCH',
          json: {
            version: current!.version,
            evaluatorUserId: evaluatorChanged ? evaluatorUserId : undefined,
            approverUserId,
            templateVersionId: templateLocked ? undefined : templateVersionId,
            reason: reason || undefined,
          },
        });
      }
      toast.success(th.common.saved);
      onDone();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.details ?? {});
        setMessage(err.message);
      } else setMessage(th.errors.unexpected);
    } finally {
      setBusy(false);
    }
  };
  const err = (k: string) =>
    errors[k]?.[0] && <p className="text-sm text-destructive">{errors[k][0]}</p>;
  const perEmployee = Object.entries(errors).filter(([k]) => k.startsWith('employees.'));
  const title =
    mode.kind === 'manual'
      ? `มอบหมาย ${mode.employee.employeeCode} ${mode.employee.name}`
      : mode.kind === 'bulk'
        ? `มอบหมายพร้อมกัน ${mode.employees.length} คน`
        : `เปลี่ยนการมอบหมาย ${mode.employee.employeeCode} ${mode.employee.name}`;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form className="grid gap-4" noValidate onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              {mode.kind === 'bulk'
                ? 'ทุกคนจะได้ผู้ประเมินคนเดียวกัน — ถ้ามีคนที่มอบหมายไม่ได้ จะไม่มีการเปลี่ยนแปลงเลย'
                : 'ผู้ประเมินต้องไม่ใช่ตัวพนักงานเอง'}
            </DialogDescription>
          </DialogHeader>
          {message && (
            <p className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">{message}</p>
          )}
          {perEmployee.length > 0 && (
            <ul className="list-disc pl-5 text-sm text-destructive">
              {perEmployee.map(([k, v]) => (
                <li key={k}>
                  {k.slice('employees.'.length)}: {v[0]}
                </li>
              ))}
            </ul>
          )}
          <div className="grid gap-2">
            <Label>ผู้ประเมิน</Label>
            <Select value={evaluatorUserId} onValueChange={setEvaluator} disabled={evaluatorLocked}>
              <SelectTrigger aria-label="ผู้ประเมิน" className="w-full">
                <SelectValue placeholder="เลือกผู้ประเมิน" />
              </SelectTrigger>
              <SelectContent>
                {evaluatorOptions.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.displayName}
                    {u.employeeCode ? ` (${u.employeeCode})` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {evaluatorLocked && (
              <p className="text-xs text-muted-foreground">เปลี่ยนผู้ประเมินได้เฉพาะก่อนส่งแบบประเมิน</p>
            )}
            {err('evaluatorUserId')}
          </div>
          <div className="grid gap-2">
            <Label>ผู้อนุมัติ</Label>
            <Select value={approver} onValueChange={setApprover}>
              <SelectTrigger aria-label="ผู้อนุมัติ" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {!current && <SelectItem value={DEFAULT}>ผู้อนุมัติประจำแผนก</SelectItem>}
                <SelectItem value={NONE}>ไม่มี</SelectItem>
                {approverOptions.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.displayName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {err('approverUserId')}
          </div>
          <div className="grid gap-2">
            <Label>Template</Label>
            <Select value={template} onValueChange={setTemplate} disabled={templateLocked}>
              <SelectTrigger aria-label="Template" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {!current && <SelectItem value={DEFAULT}>ตาม Template ของรอบ</SelectItem>}
                {current && !versions.some((v) => v.id === current.templateVersionId) && (
                  <SelectItem value={current.templateVersionId}>
                    {current.templateName} v{current.versionNo}
                  </SelectItem>
                )}
                {versions.map((v) => (
                  <SelectItem key={v.id} value={v.id}>
                    {v.templateName} v{v.versionNo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {templateLocked && (
              <p className="text-xs text-muted-foreground">เปลี่ยน Template ได้เฉพาะก่อนเริ่มประเมิน</p>
            )}
            {err('templateVersionId')}
          </div>
          {mode.kind === 'edit' && (
            <div className="grid gap-2">
              <Label htmlFor="as-reason">
                เหตุผล
                {evaluatorChanged
                  ? ' (จำเป็นเมื่อเปลี่ยนผู้ประเมิน)'
                  : reviewHandOver
                    ? ' (จำเป็นเมื่อเปลี่ยนผู้อนุมัติระหว่างตรวจ)'
                    : ' (ไม่บังคับ)'}
              </Label>
              {reviewHandOver && (
                <p className="text-xs text-muted-foreground">
                  แบบประเมินจะกลับเป็น &quot;ส่งแล้ว&quot; ให้ผู้อนุมัติคนใหม่เริ่มตรวจ
                </p>
              )}
              <Textarea
                id="as-reason"
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              {err('reason')}
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {th.common.cancel}
            </Button>
            <Button type="submit" disabled={busy || !evaluatorUserId}>
              {busy && <Loader2 className="animate-spin" />}
              {th.common.save}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
