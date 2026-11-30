import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { requirePageUser } from '@/modules/auth/session';

export default async function DashboardPage() {
  const ctx = await requirePageUser('dashboard.view');
  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">สวัสดี {ctx.displayName}</h1>
        <p className="text-sm text-muted-foreground">ภาพรวมการประเมินผลการปฏิบัติงาน</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Dashboard</CardTitle>
          <CardDescription>สรุปความคืบหน้าและผลการประเมินจะพร้อมใช้งานใน Phase 2</CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
