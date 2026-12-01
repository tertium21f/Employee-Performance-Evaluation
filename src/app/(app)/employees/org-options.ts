import { prisma } from '@/lib/db';
import type { OrgOptions } from './employee-form';

/** Active departments/positions, plus the employee's current ones even if since deactivated. */
export async function loadOrgOptions(current?: {
  departmentId: string;
  positionId: string;
}): Promise<OrgOptions> {
  const [departments, positions] = await Promise.all([
    prisma.department.findMany({
      where: { OR: [{ isActive: true }, ...(current ? [{ id: current.departmentId }] : [])] },
      select: { id: true, name: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
    prisma.position.findMany({
      where: { OR: [{ isActive: true }, ...(current ? [{ id: current.positionId }] : [])] },
      select: { id: true, name: true, departmentId: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
  ]);
  return { departments, positions };
}
