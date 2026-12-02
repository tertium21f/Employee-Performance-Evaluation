'use client';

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
import { ApiError, apiFetch } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';
import type { CategoryItem } from '@/modules/questions/categories';

export function CategoryFormDialog({
  category,
  onClose,
  onSaved,
}: {
  category: CategoryItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [code, setCode] = useState(category?.code ?? '');
  const [name, setName] = useState(category?.name ?? '');
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage(null);
    try {
      if (category) {
        await apiFetch(`/api/v1/question-categories/${category.id}`, {
          method: 'PATCH',
          json: { code, name, version: category.version },
        });
      } else {
        await apiFetch('/api/v1/question-categories', { method: 'POST', json: { code, name } });
      }
      toast.success(th.common.saved);
      onSaved();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.details ?? {});
        setMessage(err.message);
      } else setMessage(th.errors.unexpected);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{category ? `แก้ไขหมวดหมู่ ${category.name}` : 'เพิ่มหมวดหมู่'}</DialogTitle>
            <DialogDescription>หมวดหมู่ใหม่จะต่อท้ายลำดับ ปรับลำดับได้ในตาราง</DialogDescription>
          </DialogHeader>
          {message && (
            <p className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">{message}</p>
          )}
          <div className="grid gap-2">
            <Label htmlFor="cat-code">รหัส</Label>
            <Input id="cat-code" value={code} onChange={(e) => setCode(e.target.value)} />
            {errors.code?.[0] && <p className="text-sm text-destructive">{errors.code[0]}</p>}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="cat-name">ชื่อหมวดหมู่</Label>
            <Input id="cat-name" value={name} onChange={(e) => setName(e.target.value)} />
            {errors.name?.[0] && <p className="text-sm text-destructive">{errors.name[0]}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {th.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {th.common.save}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
