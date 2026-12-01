import { prisma } from '@/lib/db';

export interface OrgOption {
  id: string;
  name: string;
}
export interface PositionOption extends OrgOption {
  departmentId: string | null;
}

/** Active departments/positions plus any inactive ones the template already uses (so they can be unticked). */
export async function loadOrgOptions(
  keep: { departmentIds?: string[]; positionIds?: string[] } = {},
) {
  const [departments, positions] = await Promise.all([
    prisma.department.findMany({
      where: { OR: [{ isActive: true }, { id: { in: keep.departmentIds ?? [] } }] },
      select: { id: true, name: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
    prisma.position.findMany({
      where: { OR: [{ isActive: true }, { id: { in: keep.positionIds ?? [] } }] },
      select: { id: true, name: true, departmentId: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
  ]);
  return { departments, positions };
}
