import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { requirePageUser } from '@/modules/auth/session';
import { UploadForm } from './upload-form';

export default async function ImportPage() {
  await requirePageUser('employee.import');
  return (
    <div className="grid max-w-3xl gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">นำเข้าพนักงานจาก Excel</h1>
        <p className="text-sm text-muted-foreground">
          ระบบจะตรวจสอบทุกแถวก่อน และนำเข้าได้เมื่อไม่มีข้อผิดพลาดเลยเท่านั้น
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>1. ดาวน์โหลดแบบฟอร์ม</CardTitle>
          <CardDescription>
            แบบฟอร์มมีคำแนะนำ และรายการรหัสแผนก/ตำแหน่งปัจจุบันอยู่ในชีต &quot;คำแนะนำ&quot;
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" asChild>
            <a href="/api/v1/employees/import/template" download>
              <Download />
              ดาวน์โหลดแบบฟอร์ม (.xlsx)
            </a>
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>2. อัปโหลดไฟล์เพื่อตรวจสอบ</CardTitle>
          <CardDescription>ไฟล์ .xlsx ขนาดไม่เกิน 2 MB และไม่เกิน 1,000 แถว</CardDescription>
        </CardHeader>
        <CardContent>
          <UploadForm />
        </CardContent>
      </Card>
    </div>
  );
}
