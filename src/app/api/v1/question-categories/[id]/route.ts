import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { deleteCategory, getCategory, updateCategory } from '@/modules/questions/categories';

type Params = { id: string };

export const GET = withAuth<Params>(
  { permission: 'question_category.view' },
  async (_r, _c, { id }) => Response.json({ data: await getCategory(prisma, id) }),
);

export const PATCH = withAuth<Params>(
  { permission: 'question_category.edit' },
  async (request, ctx, { id }) => {
    await updateCategory(prisma, ctx, id, await parseJson(request, z.unknown()));
    return Response.json({ data: await getCategory(prisma, id) });
  },
);

export const DELETE = withAuth<Params>(
  { permission: 'question_category.delete' },
  async (_r, ctx, { id }) => {
    await deleteCategory(prisma, ctx, id);
    return new Response(null, { status: 204 });
  },
);
