import { prisma } from '@/lib/db';
import { searchParamsToObject } from '@/lib/list-query';
import { requirePageUser } from '@/modules/auth/session';
import { auditOptions, auditQuery, listAuditLogs } from '@/modules/audit/read';
import { can } from '@/modules/rbac/policy';
import { AuditLogsView } from './audit-logs-view';

export default async function AuditLogsPage({ searchParams }: PageProps<'/admin/audit-logs'>) {
  const ctx = await requirePageUser('audit.view');
  const raw = searchParamsToObject(await searchParams);
  const valid = auditQuery.safeParse(raw).success && !(raw.from && raw.to && raw.from > raw.to);
  const query = valid ? raw : {};
  const [result, options] = await Promise.all([listAuditLogs(prisma, query), auditOptions(prisma)]);
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Audit Log</h1>
        <p className="text-sm text-muted-foreground">
          ประวัติการเปลี่ยนแปลงข้อมูลสำคัญ — อ่านอย่างเดียว แก้ไขหรือลบไม่ได้
        </p>
      </div>
      <AuditLogsView
        result={result}
        options={options}
        query={query as Record<string, string>}
        canExport={can(ctx, 'audit.export')}
      />
    </div>
  );
}
