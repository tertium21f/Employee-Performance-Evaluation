import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/route';

/** Active departments and positions for employee form dropdowns. */
export const GET = withAuth({ permission: 'employee.view' }, async () => {
  const [departments, positions] = await Promise.all([
    prisma.department.findMany({
      where: { isActive: true },
      select: { id: true, code: true, name: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
    prisma.position.findMany({
      where: { isActive: true },
      select: { id: true, code: true, name: true, departmentId: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
  ]);
  return Response.json({ data: { departments, positions } });
});
