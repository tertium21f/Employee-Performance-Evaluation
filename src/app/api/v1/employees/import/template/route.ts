import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/route';
import { buildTemplate } from '@/modules/organization/import/template';

export const GET = withAuth({ permission: 'employee.import' }, async () => {
  const bytes = await buildTemplate(prisma);
  return new Response(Buffer.from(bytes), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="employee-import-template.xlsx"',
      'Cache-Control': 'no-store',
    },
  });
});
