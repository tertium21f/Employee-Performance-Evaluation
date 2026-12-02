import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { th } from '@/lib/i18n/th';

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <h1 className="text-lg font-semibold">404</h1>
      <p className="text-sm text-muted-foreground">{th.errors.notFound}</p>
      <Button asChild variant="outline">
        <Link href="/dashboard">กลับหน้าหลัก</Link>
      </Button>
    </main>
  );
}
