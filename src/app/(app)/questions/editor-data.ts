import { prisma } from '@/lib/db';
import { getSetting } from '@/modules/settings/service';

export async function loadEditorData(keepCategoryId?: string) {
  const [categories, departments, positions, defaultScale] = await Promise.all([
    prisma.questionCategory.findMany({
      where: { OR: [{ isActive: true }, ...(keepCategoryId ? [{ id: keepCategoryId }] : [])] },
      select: { id: true, name: true },
      orderBy: { sortOrder: 'asc' },
    }),
    prisma.department.findMany({
      where: { isActive: true },
      select: { id: true, name: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
    prisma.position.findMany({
      where: { isActive: true },
      select: { id: true, name: true, departmentId: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
    getSetting(prisma, 'scoring.defaultRatingScale'),
  ]);
  return { categories, departments, positions, defaultScale };
}
