import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { formatThaiDate } from '@/lib/dates';
import { requirePageUser } from '@/modules/auth/session';
import { getImportPreview } from '@/modules/organization/import/service';
import { ConfirmButton } from './confirm-button';

export default async function ImportPreviewPage({
  params,
}: PageProps<'/employees/import/[batchId]'>) {
  const ctx = await requirePageUser('employee.import');
  const { batchId } = await params;
  const preview = await getImportPreview(prisma, ctx, batchId).catch((e: unknown) => {
    if (e instanceof AppError && e.code === 'NOT_FOUND') notFound();
    throw e;
  });
  const { summary } = preview;
  const blocked = summary.errorRows > 0 || preview.status !== 'PREVIEW' || preview.expired;

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">ตรวจสอบข้อมูลก่อนนำเข้า</h1>
        <p className="text-sm text-muted-foreground">{preview.fileName}</p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['ทั้งหมด', summary.total],
          ['เพิ่มใหม่', summary.create],
          ['แก้ไขข้อมูลเดิม', summary.update],
          ['แถวที่มีข้อผิดพลาด', summary.errorRows],
        ].map(([label, value]) => (
          <Card key={label as string}>
            <CardContent className="py-4">
              <div className="text-sm text-muted-foreground">{label}</div>
              <div
                className={`text-2xl font-semibold ${label === 'แถวที่มีข้อผิดพลาด' && summary.errorRows > 0 ? 'text-destructive' : ''}`}
              >
                {value}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {preview.status === 'CONFIRMED' ? (
        <p className="flex items-center gap-2 rounded-md bg-primary/10 p-3 text-sm text-primary">
          <CheckCircle2 className="size-4" /> นำเข้าไฟล์นี้เรียบร้อยแล้ว
        </p>
      ) : preview.expired ? (
        <p className="flex items-center gap-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          <AlertTriangle className="size-4" /> รายการตรวจสอบนี้หมดอายุแล้ว กรุณาอัปโหลดไฟล์ใหม่
        </p>
      ) : summary.errorRows > 0 ? (
        <p
          className="flex items-center gap-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive"
          role="alert"
        >
          <AlertTriangle className="size-4 shrink-0" /> พบข้อผิดพลาด {summary.errorRows} แถว —
          แก้ไขในไฟล์ Excel แล้วอัปโหลดใหม่ (ระบบยังไม่ได้นำเข้าข้อมูลใด)
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <ConfirmButton batchId={preview.id} disabled={blocked} total={summary.total} />
        <Button variant="outline" asChild>
          <Link href="/employees/import">อัปโหลดไฟล์ใหม่</Link>
        </Button>
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>แถว</TableHead>
              <TableHead>รหัสพนักงาน</TableHead>
              <TableHead>ชื่อ-นามสกุล</TableHead>
              <TableHead>วันเริ่มงาน</TableHead>
              <TableHead>การดำเนินการ</TableHead>
              <TableHead>ผลการตรวจสอบ</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {preview.rows.map((r) => (
              <TableRow key={r.rowNumber} className={r.errors.length ? 'bg-destructive/5' : ''}>
                <TableCell>{r.rowNumber}</TableCell>
                <TableCell className="font-mono text-xs">{r.employeeCode || '—'}</TableCell>
                <TableCell>{r.display?.name || '—'}</TableCell>
                <TableCell>
                  {r.data ? formatThaiDate(r.data.startDate) : r.display?.startDate || '—'}
                </TableCell>
                <TableCell>
                  {r.action === 'UPDATE' ? (
                    <Badge variant="secondary">แก้ไข</Badge>
                  ) : r.action ? (
                    <Badge variant="outline">เพิ่มใหม่</Badge>
                  ) : (
                    '—'
                  )}
                </TableCell>
                <TableCell>
                  {r.errors.length === 0 ? (
                    <span className="text-primary">ถูกต้อง</span>
                  ) : (
                    <ul className="list-disc pl-4 text-sm text-destructive">
                      {r.errors.map((e) => (
                        <li key={e}>{e}</li>
                      ))}
                    </ul>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
