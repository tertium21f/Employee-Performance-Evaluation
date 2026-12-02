'use client';

import { Loader2, Pencil, UserMinus, UserPlus, Users, Wand2, XCircle } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { SearchBox, useListNavigation } from '@/components/data-table/list-toolbar';
import { Pagination } from '@/components/data-table/pagination';
import { ReasonDialog } from '@/components/reason-dialog';
import { Badge } from '@/components/ui/badge';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ApiError, apiFetch } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';
import { SKIP_REASON_TEXT, type SkipReason } from '@/modules/assignments/skip-reasons';
import { EVALUATION_STATUS_LABEL } from '@/modules/periods/labels';
import type { ParticipantItem } from '@/modules/periods/setup';
import { AddParticipantsDialog } from './add-participants-dialog';
import { AssignmentDialog, type AssignmentDialogMode, type UserOption } from './assignment-dialog';
import type { VersionOption } from './rules-editor';

const CANCELLABLE = ['PENDING', 'IN_PROGRESS', 'RETURNED'];
/** after review starts the approver and evaluator are history (D-51) */
const EDITABLE = ['PENDING', 'IN_PROGRESS', 'RETURNED', 'SUBMITTED', 'UNDER_REVIEW'];
interface Option {
  id: string;
  name: string;
}
interface AutoResult {
  created: number;
  skipped: { employeeId: string; employeeCode: string; reason: SkipReason; message?: string }[];
}

export function ParticipantsPanel(props: {
  periodId: string;
  editable: boolean;
  perms: { addParticipants: boolean; assign: boolean; edit: boolean; cancel: boolean };
  items: ParticipantItem[];
  total: number;
  query: { page: number; pageSize: number; search: string; assigned?: string };
  departments: Option[];
  positions: Option[];
  versions: VersionOption[];
  evaluators: UserOption[];
  approvers: UserOption[];
}) {
  const router = useRouter();
  const navigate = useListNavigation(
    usePathname(),
    { tab: 'participants', ...props.query },
    router.push,
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [dialog, setDialog] = useState<AssignmentDialogMode | null>(null);
  const [adding, setAdding] = useState(false);
  const [cancelling, setCancelling] = useState<ParticipantItem | null>(null);
  const [auto, setAuto] = useState<AutoResult | null>(null);
  const [busy, setBusy] = useState(false);
  const { editable, perms } = props;
  const done = () => {
    setDialog(null);
    setAdding(false);
    setSelected([]);
    router.refresh();
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : th.errors.unexpected);
      router.refresh();
    } finally {
      setBusy(false);
    }
  };
  const autoAssign = () =>
    run(async () => {
      const { data } = await apiFetch<{ data: AutoResult }>(
        `/api/v1/periods/${props.periodId}/auto-assign`,
        { method: 'POST', json: {} },
      );
      setAuto(data);
      router.refresh();
    });
  const remove = (p: ParticipantItem) =>
    run(async () => {
      await apiFetch(`/api/v1/periods/${props.periodId}/participants/${p.employeeId}`, {
        method: 'DELETE',
      });
      toast.success(`นำ ${p.employeeCode} ออกจากรอบแล้ว`);
      router.refresh();
    });
  const selectable = props.items.filter((p) => !p.assignment);
  const chosen = props.items.filter((p) => selected.includes(p.employeeId));

  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <SearchBox
          initial={props.query.search}
          placeholder="ค้นหารหัสหรือชื่อพนักงาน"
          onSearch={(search) => navigate({ search, page: 1 })}
        />
        <Select
          value={props.query.assigned ?? 'all'}
          onValueChange={(v) => navigate({ assigned: v === 'all' ? undefined : v, page: 1 })}
        >
          <SelectTrigger className="sm:w-48" aria-label="สถานะการมอบหมาย">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">ทุกคน</SelectItem>
            <SelectItem value="no">ยังไม่ได้มอบหมาย</SelectItem>
            <SelectItem value="yes">มอบหมายแล้ว</SelectItem>
          </SelectContent>
        </Select>
        {editable && (
          <div className="flex flex-wrap gap-2 lg:ml-auto">
            {perms.addParticipants && (
              <Button variant="outline" onClick={() => setAdding(true)}>
                <UserPlus />
                เพิ่มผู้เข้าร่วม
              </Button>
            )}
            {perms.assign && (
              <>
                <Button variant="outline" disabled={busy} onClick={() => void autoAssign()}>
                  {busy ? <Loader2 className="animate-spin" /> : <Wand2 />}
                  Auto Assign จากหัวหน้าหลัก
                </Button>
                <Button
                  disabled={chosen.length === 0}
                  onClick={() => setDialog({ kind: 'bulk', employees: chosen })}
                >
                  <Users />
                  มอบหมายพร้อมกัน{chosen.length ? ` (${chosen.length})` : ''}
                </Button>
              </>
            )}
          </div>
        )}
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              {editable && perms.assign && (
                <TableHead className="w-10">
                  <Checkbox
                    aria-label="เลือกทุกคนที่ยังไม่ได้มอบหมาย"
                    checked={
                      selectable.length > 0 &&
                      selectable.every((p) => selected.includes(p.employeeId))
                    }
                    onCheckedChange={(c) =>
                      setSelected(c === true ? selectable.map((p) => p.employeeId) : [])
                    }
                  />
                </TableHead>
              )}
              <TableHead>พนักงาน</TableHead>
              <TableHead>แผนก / ตำแหน่ง</TableHead>
              <TableHead>ผู้ประเมิน</TableHead>
              <TableHead>Template</TableHead>
              <TableHead>ผู้อนุมัติ</TableHead>
              <TableHead>สถานะ</TableHead>
              {editable && <TableHead className="text-right">{th.common.actions}</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {props.items.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                  ยังไม่มีผู้เข้าร่วม{editable ? ' — กด “เพิ่มผู้เข้าร่วม”' : ''}
                </TableCell>
              </TableRow>
            )}
            {props.items.map((p) => {
              const a = p.assignment;
              return (
                <TableRow key={p.employeeId} data-testid="participant-row">
                  {editable && perms.assign && (
                    <TableCell>
                      {!a && (
                        <Checkbox
                          aria-label={`เลือก ${p.employeeCode}`}
                          checked={selected.includes(p.employeeId)}
                          onCheckedChange={(c) =>
                            setSelected((s) =>
                              c === true
                                ? [...s, p.employeeId]
                                : s.filter((x) => x !== p.employeeId),
                            )
                          }
                        />
                      )}
                    </TableCell>
                  )}
                  <TableCell>
                    <span className="font-medium">{p.name}</span>
                    <span className="block font-mono text-xs text-muted-foreground">
                      {p.employeeCode}
                    </span>
                  </TableCell>
                  <TableCell className="text-sm">
                    {p.departmentName}
                    <span className="block text-xs text-muted-foreground">{p.positionName}</span>
                  </TableCell>
                  <TableCell>
                    {a ? (
                      a.evaluatorName
                    ) : (
                      <Badge variant="outline" className="border-destructive text-destructive">
                        ยังไม่มีผู้ประเมิน
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-sm">
                    {a ? `${a.templateName} v${a.versionNo}` : '—'}
                  </TableCell>
                  <TableCell className="text-sm">
                    {a ? (a.approverName ?? <span className="text-destructive">ไม่มี</span>) : '—'}
                  </TableCell>
                  <TableCell>
                    {a ? (
                      <Badge variant="secondary">
                        {EVALUATION_STATUS_LABEL[a.evaluationStatus]}
                      </Badge>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                  {editable && (
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        {!a && perms.assign && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDialog({ kind: 'manual', employee: p })}
                          >
                            <UserPlus />
                            มอบหมาย
                          </Button>
                        )}
                        {a && perms.edit && EDITABLE.includes(a.evaluationStatus) && (
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`เปลี่ยนการมอบหมาย ${p.employeeCode}`}
                            onClick={() => setDialog({ kind: 'edit', employee: p })}
                          >
                            <Pencil />
                            เปลี่ยน
                          </Button>
                        )}
                        {a && perms.cancel && CANCELLABLE.includes(a.evaluationStatus) && (
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`ยกเลิกการมอบหมาย ${p.employeeCode}`}
                            onClick={() => setCancelling(p)}
                          >
                            <XCircle />
                            ยกเลิก
                          </Button>
                        )}
                        {!a && perms.addParticipants && (
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`นำ ${p.employeeCode} ออกจากรอบ`}
                            disabled={busy}
                            onClick={() => void remove(p)}
                          >
                            <UserMinus />
                            นำออก
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <Pagination
        page={props.query.page}
        pageSize={props.query.pageSize}
        total={props.total}
        onPageChange={(page) => navigate({ page })}
      />

      {adding && (
        <AddParticipantsDialog
          periodId={props.periodId}
          departments={props.departments}
          positions={props.positions}
          onClose={() => setAdding(false)}
          onDone={done}
        />
      )}
      {dialog && (
        <AssignmentDialog
          periodId={props.periodId}
          mode={dialog}
          evaluators={props.evaluators}
          approvers={props.approvers}
          versions={props.versions}
          onClose={() => setDialog(null)}
          onDone={done}
        />
      )}
      <ReasonDialog
        open={!!cancelling}
        onOpenChange={(o) => !o && setCancelling(null)}
        title={`ยกเลิกการมอบหมาย ${cancelling?.employeeCode ?? ''}`}
        description="แบบประเมินของพนักงานคนนี้จะถูกยกเลิก (มอบหมายใหม่ได้ภายหลัง)"
        confirmLabel="ยกเลิกการมอบหมาย"
        onConfirm={(reason) =>
          run(async () => {
            const a = cancelling!.assignment!;
            await apiFetch(`/api/v1/assignments/${a.id}/cancel`, {
              method: 'POST',
              json: { version: a.version, reason },
            });
            setCancelling(null);
            toast.success('ยกเลิกการมอบหมายแล้ว');
            router.refresh();
          })
        }
      />
      <Dialog open={!!auto} onOpenChange={(o) => !o && setAuto(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>ผล Auto Assign</DialogTitle>
            <DialogDescription data-testid="auto-assign-result">
              มอบหมายใหม่ {auto?.created ?? 0} คน
              {auto?.skipped.length ? ` · ข้าม ${auto.skipped.length} คน` : ''}
            </DialogDescription>
          </DialogHeader>
          {auto && auto.skipped.length > 0 && (
            <ul className="grid max-h-64 gap-1 overflow-y-auto text-sm">
              {auto.skipped.map((s) => (
                <li key={s.employeeId}>
                  <span className="font-mono">{s.employeeCode}</span>:{' '}
                  {s.message ?? SKIP_REASON_TEXT[s.reason]}
                </li>
              ))}
            </ul>
          )}
          <DialogFooter>
            <Button onClick={() => setAuto(null)}>ตกลง</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
