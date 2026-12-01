import { prisma } from '@/lib/db';
import { searchParamsToObject } from '@/lib/list-query';
import { requirePageUser } from '@/modules/auth/session';
import { can } from '@/modules/rbac/policy';
import { listTemplates, listTemplatesQuery } from '@/modules/templates/templates';
import { loadOrgOptions } from './org-options';
import { TemplatesTable } from './templates-table';

export default async function TemplatesPage({ searchParams }: PageProps<'/templates'>) {
  const ctx = await requirePageUser('template.view');
  const raw = searchParamsToObject(await searchParams);
  const parsed = listTemplatesQuery.safeParse(raw);
  const q = parsed.success ? parsed.data : listTemplatesQuery.parse({});
  const [{ items, total }, org] = await Promise.all([listTemplates(prisma, q), loadOrgOptions()]);
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Evaluation Templates</h1>
        <p className="text-sm text-muted-foreground">
          แบบประเมินที่สร้างจาก Question Bank — แก้ไขได้ในเวอร์ชันร่าง และเผยแพร่เพื่อใช้ในรอบประเมิน
        </p>
      </div>
      <TemplatesTable
        items={items}
        total={total}
        query={{
          page: q.page,
          pageSize: q.pageSize,
          search: q.search ?? '',
          active: q.active,
          departmentId: q.departmentId,
        }}
        {...org}
        canCreate={can(ctx, 'template.create')}
      />
    </div>
  );
}
