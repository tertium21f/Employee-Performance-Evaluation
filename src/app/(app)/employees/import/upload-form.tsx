'use client';

import { Loader2, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { th } from '@/lib/i18n/th';

export function UploadForm() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.append('file', file);
    try {
      const res = await fetch('/api/v1/employees/import', { method: 'POST', body: form });
      const body = (await res.json().catch(() => null)) as {
        batchId?: string;
        error?: { message?: string };
      } | null;
      if (!res.ok || !body?.batchId) {
        setError(body?.error?.message ?? th.errors.unexpected);
        return;
      }
      router.push(`/employees/import/${body.batchId}`);
    } catch {
      setError(th.errors.unexpected);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-3">
      <div className="grid gap-2">
        <Label htmlFor="import-file">ไฟล์ Excel</Label>
        <Input
          id="import-file"
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </div>
      {error && (
        <p role="status" className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <div>
        <Button type="submit" disabled={!file || busy}>
          {busy ? <Loader2 className="animate-spin" /> : <Upload />}
          ตรวจสอบไฟล์
        </Button>
      </div>
    </form>
  );
}
