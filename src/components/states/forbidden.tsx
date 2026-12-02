import { ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { th } from '@/lib/i18n/th';

export function Forbidden() {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
      <ShieldAlert className="size-10 text-muted-foreground" />
      <h1 className="text-lg font-semibold">ไม่มีสิทธิ์เข้าถึง</h1>
      <p className="max-w-sm text-sm text-muted-foreground">{th.errors.forbidden}</p>
      <Button asChild variant="outline">
        <Link href="/dashboard">กลับหน้าหลัก</Link>
      </Button>
    </div>
  );
}
