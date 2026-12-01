'use client';

import { AlertCircle, CheckCircle2, Loader2, PlayCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ApiError, apiFetch } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';
import {
  READINESS_GROUP_LABEL,
  type ReadinessCode,
  type ReadinessIssue,
} from '@/modules/periods/readiness-labels';

export function ReadinessPanel({
  periodId,
  version,
  status,
  readiness,
  canManage,
}: {
  periodId: string;
  version: number;
  status: 'DRAFT' | 'OPEN' | 'CLOSED' | 'ARCHIVED';
  readiness: {
    ready: boolean;
    issues: ReadinessIssue[];
    summary: { participants: number; assigned: number };
  };
  canManage: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const groups = new Map<ReadinessCode, ReadinessIssue[]>();
  for (const i of readiness.issues) groups.set(i.code, [...(groups.get(i.code) ?? []), i]);

  const open = async () => {
    setBusy(true);
    try {
      await apiFetch(`/api/v1/periods/${periodId}/open`, { method: 'POST', json: { version } });
      toast.success('เปิดรอบประเมินแล้ว');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : th.errors.unexpected);
    } finally {
      setBusy(false);
      router.refresh();
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="grid gap-1">
          <CardTitle>ตรวจความพร้อมก่อนเปิดรอบ</CardTitle>
          <p className="text-sm text-muted-foreground" data-testid="readiness-summary">
            ผู้เข้าร่วม {readiness.summary.participants} คน · มอบหมายแล้ว {readiness.summary.assigned} คน
          </p>
        </div>
        {status === 'DRAFT' && canManage && (
          <div className="grid justify-items-start gap-1 sm:justify-items-end">
            <Button disabled={busy || !readiness.ready} onClick={() => void open()}>
              {busy ? <Loader2 className="animate-spin" /> : <PlayCircle />}
              เปิดรอบประเมิน
            </Button>
            {!readiness.ready && (
              <span className="text-xs text-muted-foreground">
                ต้องแก้ {readiness.issues.length} รายการก่อนจึงจะเปิดได้
              </span>
            )}
          </div>
        )}
      </CardHeader>
      <CardContent className="grid gap-3">
        {status !== 'DRAFT' && (
          <p className="text-sm text-muted-foreground">
            รอบนี้เปิดแล้ว — รายการด้านล่างใช้ตรวจผู้เข้าร่วมที่เพิ่มภายหลัง
          </p>
        )}
        {readiness.ready ? (
          <Alert>
            <CheckCircle2 />
            <AlertTitle>พร้อมเปิดรอบ</AlertTitle>
            <AlertDescription>ผู้เข้าร่วมทุกคนมีผู้ประเมิน Template และผู้อนุมัติครบ</AlertDescription>
          </Alert>
        ) : (
          [...groups.entries()].map(([code, list]) => (
            <Alert key={code} variant="destructive" data-testid="readiness-group">
              <AlertCircle />
              <AlertTitle>
                {READINESS_GROUP_LABEL[code]} ({list.length})
              </AlertTitle>
              <AlertDescription>
                <ul className="mt-1 grid gap-1">
                  {list.map((i, n) => (
                    <li key={n}>
                      {i.employeeCode && (
                        <span className="font-medium">
                          {i.employeeCode} {i.employeeName}:{' '}
                        </span>
                      )}
                      {i.message}
                    </li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          ))
        )}
      </CardContent>
    </Card>
  );
}
