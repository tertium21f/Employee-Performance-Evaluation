import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { deleteQuestion, getQuestion, updateQuestion } from '@/modules/questions/service';

type Params = { id: string };

export const GET = withAuth<Params>({ permission: 'question.view' }, async (_r, _c, { id }) =>
  Response.json({ data: await getQuestion(prisma, id) }),
);

export const PATCH = withAuth<Params>(
  { permission: 'question.edit' },
  async (request, ctx, { id }) => {
    await updateQuestion(prisma, ctx, id, await parseJson(request, z.unknown()));
    return Response.json({ data: await getQuestion(prisma, id) });
  },
);

export const DELETE = withAuth<Params>(
  { permission: 'question.delete' },
  async (_r, ctx, { id }) => {
    await deleteQuestion(prisma, ctx, id);
    return new Response(null, { status: 204 });
  },
);
