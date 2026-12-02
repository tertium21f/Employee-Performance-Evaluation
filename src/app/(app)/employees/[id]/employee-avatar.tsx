'use client';

import { Camera, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';
import type { EmployeeDetail } from '@/modules/organization/employees';

export function EmployeeAvatar({
  employee,
  canEdit,
}: {
  employee: EmployeeDetail;
  canEdit: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const src = employee.photoKey
    ? `/api/v1/employees/${employee.id}/photo?k=${employee.photoKey}`
    : undefined;

  const send = async (init: RequestInit) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/employees/${employee.id}/photo`, init);
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new ApiError(res.status, 'ERROR', body?.error?.message ?? th.errors.unexpected);
      }
      toast.success(th.common.saved);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : th.errors.unexpected);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div className="flex flex-col items-center gap-1">
      <Avatar className="size-16">
        {src && <AvatarImage src={src} alt={`รูปของ ${employee.firstName}`} />}
        <AvatarFallback className="bg-primary/10 text-lg text-primary">
          {employee.firstName.charAt(0)}
        </AvatarFallback>
      </Avatar>
      {canEdit && (
        <div className="flex">
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            aria-label="เลือกรูปโปรไฟล์"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const form = new FormData();
              form.append('file', file);
              void send({ method: 'PUT', body: form });
            }}
          />
          <Button
            variant="ghost"
            size="icon"
            disabled={busy}
            aria-label="เปลี่ยนรูป"
            onClick={() => input.current?.click()}
          >
            <Camera />
          </Button>
          {employee.hasPhoto && (
            <Button
              variant="ghost"
              size="icon"
              disabled={busy}
              aria-label="ลบรูป"
              onClick={() => void send({ method: 'DELETE' })}
            >
              <Trash2 />
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
