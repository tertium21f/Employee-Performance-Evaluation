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
import { ApiError, apiFetch } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';
import { emptyPeriodForm, PeriodFields, periodBody } from './period-fields';

export function PeriodFormDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState(emptyPeriodForm);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage(null);
    try {
      const { id } = await apiFetch<{ id: string }>('/api/v1/periods', {
        method: 'POST',
        json: periodBody(form),
      });
      toast.success(th.common.saved);
      router.push(`/periods/${id}?tab=rules`);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.details ?? {});
        setMessage(err.message);
      } else setMessage(th.errors.unexpected);
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-4xl">
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>สร้างรอบการประเมิน</DialogTitle>
            <DialogDescription>
              รอบใหม่จะเป็นร่าง — ตั้ง Template เลือกผู้เข้าร่วม และมอบหมายผู้ประเมินก่อนเปิดรอบ
            </DialogDescription>
          </DialogHeader>
          {message && (
            <p className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">{message}</p>
          )}
          <PeriodFields value={form} onChange={setForm} errors={errors} />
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
