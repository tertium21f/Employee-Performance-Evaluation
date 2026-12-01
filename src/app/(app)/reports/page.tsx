import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { requirePageUser } from '@/modules/auth/session';
import { REPORT_META, REPORT_TYPES } from '@/modules/reports/types';

export default async function ReportsPage() {
  await requirePageUser('report.view');
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">รายงาน</h1>
        <p className="text-sm text-muted-foreground">
          ทุกรายงานแสดงเฉพาะข้อมูลตามสิทธิ์ของคุณ กรอง เรียง และ Export เป็น Excel ได้
        </p>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {REPORT_TYPES.map((t) => (
          <Link key={t} href={`/reports/${t}`} className="group rounded-xl focus-visible:outline-2">
            <Card className="h-full transition-colors group-hover:bg-muted/50">
              <CardHeader>
                <CardTitle className="flex items-center justify-between gap-2">
                  {REPORT_META[t].title}
                  <ChevronRight className="size-4 text-muted-foreground" />
                </CardTitle>
                <CardDescription>{REPORT_META[t].description}</CardDescription>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
