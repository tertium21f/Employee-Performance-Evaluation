'use client';

import { Archive, Copy, Eye, Pencil, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmAction } from '@/components/confirm-action';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { VersionStatusBadge } from '@/components/version-status-badge';
import { ApiError, apiFetch } from '@/lib/api-client';
import { formatThaiDate } from '@/lib/dates';
import { th } from '@/lib/i18n/th';
import type { TemplateDetail } from '@/modules/templates/templates';

type Version = TemplateDetail['versions'][number];

export function VersionsTable({
  template: t,
  canEdit,
  canCreate,
  canDelete,
  canPublish,
}: {
  template: TemplateDetail;
  canEdit: boolean;
  canCreate: boolean;
  canDelete: boolean;
  canPublish: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<{ kind: 'archive' | 'delete'; v: Version } | null>(null);
  const hasDraft = t.versions.some((v) => v.status === 'DRAFT');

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
  const newVersion = () =>
    run(async () => {
      const { id } = await apiFetch<{ id: string }>(`/api/v1/templates/${t.id}/versions`, {
        method: 'POST',
      });
      toast.success('สร้างเวอร์ชันใหม่แล้ว');
      router.push(`/templates/${t.id}/versions/${id}`);
    });
  const duplicate = () =>
    run(async () => {
      const { id } = await apiFetch<{ id: string }>(`/api/v1/templates/${t.id}/duplicate`, {
        method: 'POST',
      });
      toast.success('สร้างสำเนาแล้ว');
      router.push(`/templates/${id}`);
    });

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="grid gap-1">
          <CardTitle>เวอร์ชัน</CardTitle>
          <CardDescription>
            เวอร์ชันที่เผยแพร่แล้วแก้ไขไม่ได้ หากต้องการแก้ให้สร้างเวอร์ชันใหม่ (เวอร์ชันเดิมยังใช้ต่อได้จนกว่าจะ Archive)
          </CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <Button
              disabled={busy || hasDraft}
              title={hasDraft ? 'มีเวอร์ชันร่างอยู่แล้ว แก้ไขหรือลบเวอร์ชันร่างก่อน' : undefined}
              onClick={() => void newVersion()}
            >
              <Plus />
              สร้างเวอร์ชันใหม่
            </Button>
          )}
          {canCreate && (
            <Button variant="outline" disabled={busy} onClick={() => void duplicate()}>
              <Copy />
              Duplicate
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {hasDraft && canEdit && (
          <p className="mb-3 text-sm text-muted-foreground">
            มีเวอร์ชันร่างอยู่แล้ว จึงสร้างเวอร์ชันใหม่ไม่ได้จนกว่าจะเผยแพร่หรือลบร่าง
          </p>
        )}
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>เวอร์ชัน</TableHead>
                <TableHead>สถานะ</TableHead>
                <TableHead>เผยแพร่เมื่อ</TableHead>
                <TableHead>ผู้เผยแพร่</TableHead>
                <TableHead className="text-right">{th.common.actions}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {t.versions.map((v) => (
                <TableRow key={v.id}>
                  <TableCell className="font-medium">v{v.versionNo}</TableCell>
                  <TableCell>
                    <VersionStatusBadge status={v.status} />
                  </TableCell>
                  <TableCell>{v.publishedAt ? formatThaiDate(v.publishedAt) : '—'}</TableCell>
                  <TableCell>{v.publishedBy ?? '—'}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button asChild variant="ghost" size="sm">
                        <Link href={`/templates/${t.id}/versions/${v.id}`}>
                          {v.status === 'DRAFT' && canEdit ? <Pencil /> : <Eye />}
                          {v.status === 'DRAFT' && canEdit ? 'แก้ไข' : 'ดู'}
                        </Link>
                      </Button>
                      <Button asChild variant="ghost" size="sm">
                        <Link href={`/templates/${t.id}/versions/${v.id}/preview`}>Preview</Link>
                      </Button>
                      {v.status === 'PUBLISHED' && canPublish && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          onClick={() => setConfirm({ kind: 'archive', v })}
                        >
                          <Archive />
                          Archive
                        </Button>
                      )}
                      {v.status === 'DRAFT' && canDelete && t.versions.length > 1 && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          onClick={() => setConfirm({ kind: 'delete', v })}
                        >
                          <Trash2 />
                          ลบร่าง
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
      <ConfirmAction
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={
          confirm?.kind === 'archive'
            ? `Archive เวอร์ชัน ${confirm.v.versionNo}?`
            : `ลบเวอร์ชันร่าง ${confirm?.v.versionNo ?? ''}?`
        }
        description={
          confirm?.kind === 'archive'
            ? 'เวอร์ชันที่ Archive แล้วจะไม่ถูกเสนอให้ใช้ในรอบประเมินใหม่และย้อนกลับไม่ได้ ส่วนรอบที่ใช้อยู่แล้วไม่ได้รับผล'
            : 'เนื้อหาในเวอร์ชันร่างนี้จะถูกลบและกู้คืนไม่ได้'
        }
        onConfirm={() => {
          const c = confirm!;
          setConfirm(null);
          void run(async () => {
            if (c.kind === 'archive') {
              await apiFetch(`/api/v1/template-versions/${c.v.id}/archive`, {
                method: 'POST',
                json: { version: c.v.version },
              });
              toast.success('Archive แล้ว');
            } else {
              await apiFetch(`/api/v1/template-versions/${c.v.id}`, { method: 'DELETE' });
              toast.success('ลบเวอร์ชันร่างแล้ว');
            }
            router.refresh();
          });
        }}
      />
    </Card>
  );
}
