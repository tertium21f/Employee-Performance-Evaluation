'use client';

import { useRouter } from 'next/navigation';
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
import { Textarea } from '@/components/ui/textarea';
import { ApiError, apiFetch } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';
import { ApplicabilityPicker } from './applicability-picker';
import type { OrgOption, PositionOption } from './org-options';

export function TemplateFormDialog({
  departments,
  positions,
  onClose,
}: {
  departments: OrgOption[];
  positions: PositionOption[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [applicability, setApplicability] = useState({
    departmentIds: [] as string[],
    positionIds: [] as string[],
  });
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage(null);
    try {
      const { id, versionId } = await apiFetch<{ id: string; versionId: string }>(
        '/api/v1/templates',
        {
          method: 'POST',
          json: { code, name, description, ...applicability },
        },
      );
      toast.success(th.common.saved);
      router.push(`/templates/${id}/versions/${versionId}`);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.details ?? {});
        setMessage(err.message);
      } else setMessage(th.errors.unexpected);
      setBusy(false);
    }
  };
  const err = (k: string) =>
    errors[k]?.[0] && <p className="text-sm text-destructive">{errors[k][0]}</p>;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>สร้างแบบประเมิน</DialogTitle>
            <DialogDescription>ระบบจะสร้างเวอร์ชัน 1 แบบร่าง แล้วพาไปหน้าจัดคำถาม</DialogDescription>
          </DialogHeader>
          {message && (
            <p className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">{message}</p>
          )}
          <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
            <div className="grid gap-2">
              <Label htmlFor="tpl-code">รหัส</Label>
              <Input id="tpl-code" value={code} onChange={(e) => setCode(e.target.value)} />
              {err('code')}
            </div>
            <div className="grid gap-2">
              <Label htmlFor="tpl-name">ชื่อแบบประเมิน</Label>
              <Input id="tpl-name" value={name} onChange={(e) => setName(e.target.value)} />
              {err('name')}
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="tpl-desc">คำอธิบาย (ไม่บังคับ)</Label>
            <Textarea
              id="tpl-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <ApplicabilityPicker
            departments={departments}
            positions={positions}
            {...applicability}
            onChange={setApplicability}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {th.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              สร้าง
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
