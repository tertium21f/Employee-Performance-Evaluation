'use client';

import { CheckCircle2, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmAction } from '@/components/confirm-action';
import { Button } from '@/components/ui/button';
import { ApiError, apiFetch } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';

export function ConfirmButton({
  batchId,
  disabled,
  total,
}: {
  batchId: string;
  disabled: boolean;
  total: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    setOpen(false);
    setBusy(true);
    try {
      const res = await apiFetch<{ data: { created: number; updated: number } }>(
        `/api/v1/employees/import/${batchId}/confirm`,
        { method: 'POST' },
      );
      toast.success(`นำเข้าเรียบร้อย: เพิ่มใหม่ ${res.data.created} คน, แก้ไข ${res.data.updated} คน`);
      router.push('/employees');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : th.errors.unexpected);
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button disabled={disabled || busy} onClick={() => setOpen(true)}>
        {busy ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
        ยืนยันนำเข้า
      </Button>
      <ConfirmAction
        open={open}
        onOpenChange={setOpen}
        title="ยืนยันการนำเข้าข้อมูล?"
        description={`ระบบจะบันทึกข้อมูลพนักงาน ${total} รายการในครั้งเดียว`}
        confirmLabel="นำเข้า"
        onConfirm={confirm}
      />
    </>
  );
}
