'use client';

import { Loader2, Power, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmAction } from '@/components/confirm-action';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError, apiFetch } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';
import type { TemplateDetail } from '@/modules/templates/templates';
import { ApplicabilityPicker } from '../applicability-picker';
import type { OrgOption, PositionOption } from '../org-options';

export function TemplateSettings({
  template: t,
  departments,
  positions,
  canEdit,
  canDelete,
}: {
  template: TemplateDetail;
  departments: OrgOption[];
  positions: PositionOption[];
  canEdit: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const [code, setCode] = useState(t.code);
  const [applicability, setApplicability] = useState({
    departmentIds: t.departmentIds,
    positionIds: t.positionIds,
  });
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<'toggle' | 'delete' | null>(null);
  const everPublished = t.versions.some((v) => v.status !== 'DRAFT');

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
  const patch = (json: Record<string, unknown>) =>
    run(async () => {
      await apiFetch(`/api/v1/templates/${t.id}`, {
        method: 'PATCH',
        json: { updatedAt: t.updatedAt, ...json },
      });
      toast.success(th.common.saved);
      router.refresh();
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle>ข้อมูลแบบประเมิน</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid max-w-xs gap-2">
          <Label htmlFor="tpl-code">รหัส</Label>
          <Input
            id="tpl-code"
            value={code}
            disabled={!canEdit}
            onChange={(e) => setCode(e.target.value)}
          />
          {errors.code?.[0] && <p className="text-sm text-destructive">{errors.code[0]}</p>}
        </div>
        <ApplicabilityPicker
          departments={departments}
          positions={positions}
          {...applicability}
          onChange={setApplicability}
          disabled={!canEdit}
        />
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <Button disabled={busy} onClick={() => void patch({ code, ...applicability })}>
              {busy && <Loader2 className="animate-spin" />}
              {th.common.save}
            </Button>
          )}
          {canEdit && canDelete && (
            <Button variant="outline" disabled={busy} onClick={() => setConfirm('toggle')}>
              <Power />
              {t.isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
            </Button>
          )}
          {canDelete && (
            <Button
              variant="outline"
              disabled={busy || everPublished}
              title={everPublished ? 'แบบประเมินที่เคยเผยแพร่แล้วลบไม่ได้ ให้ปิดใช้งานแทน' : undefined}
              onClick={() => setConfirm('delete')}
            >
              <Trash2 />
              ลบแบบประเมิน
            </Button>
          )}
        </div>
      </CardContent>
      <ConfirmAction
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={
          confirm === 'delete'
            ? 'ลบแบบประเมินนี้?'
            : t.isActive
              ? 'ปิดใช้งานแบบประเมินนี้?'
              : 'เปิดใช้งานแบบประเมินนี้?'
        }
        description={
          confirm === 'delete'
            ? 'เวอร์ชันร่างทั้งหมดจะถูกลบและกู้คืนไม่ได้'
            : 'แบบประเมินที่ปิดใช้งานจะไม่ถูกเสนอให้เลือกตอนตั้งค่ารอบประเมินใหม่ ส่วนรอบที่ใช้อยู่ไม่ได้รับผล'
        }
        onConfirm={() => {
          const kind = confirm;
          setConfirm(null);
          if (kind === 'toggle') void patch({ isActive: !t.isActive });
          else
            void run(async () => {
              await apiFetch(`/api/v1/templates/${t.id}`, { method: 'DELETE' });
              toast.success('ลบแบบประเมินแล้ว');
              router.push('/templates');
            });
        }}
      />
    </Card>
  );
}
