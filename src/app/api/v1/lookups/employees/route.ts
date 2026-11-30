import { z } from 'zod';
import { prisma } from '@/lib/db';
import { AppError, parseInput } from '@/lib/errors';
import { withAuth } from '@/lib/route';
import { canAny } from '@/modules/rbac/policy';

const query = z.object({ q: z.string().trim().max(100).default('') });

/** Employee picker for linking user accounts (Design §6: users ↔ employees). */
export const GET = withAuth({}, async (request, ctx) => {
  if (!canAny(ctx, ['user.create', 'user.edit'])) throw new AppError('FORBIDDEN');
  const { q } = parseInput(query, Object.fromEntries(new URL(request.url).searchParams));
  const rows = await prisma.employee.findMany({
    where: q
      ? {
          OR: [
            { employeeCode: { contains: q, mode: 'insensitive' } },
            { firstName: { contains: q, mode: 'insensitive' } },
            { lastName: { contains: q, mode: 'insensitive' } },
            { nickname: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {},
    select: {
      id: true,
      employeeCode: true,
      firstName: true,
      lastName: true,
      user: { select: { id: true } },
    },
    orderBy: { employeeCode: 'asc' },
    take: 20,
  });
  return Response.json({
    data: rows.map((e) => ({
      id: e.id,
      employeeCode: e.employeeCode,
      name: `${e.firstName} ${e.lastName}`,
      linkedUserId: e.user?.id ?? null,
    })),
  });
});
