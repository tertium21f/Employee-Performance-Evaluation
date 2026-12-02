import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseInput } from '@/lib/errors';
import { parseJson } from '@/lib/http';
import { searchParamsToObject } from '@/lib/list-query';
import { withAuth } from '@/lib/route';
import { createQuestion, listQuestions, listQuestionsQuery } from '@/modules/questions/service';

export const GET = withAuth({ permission: 'question.view' }, async (request) => {
  const raw = searchParamsToObject(new URL(request.url).searchParams);
  const q = parseInput(listQuestionsQuery, raw);
  const { items, total } = await listQuestions(prisma, raw);
  return Response.json({ data: items, meta: { page: q.page, pageSize: q.pageSize, total } });
});

export const POST = withAuth({ permission: 'question.create' }, async (request, ctx) => {
  const { id } = await createQuestion(prisma, ctx, await parseJson(request, z.unknown()));
  return Response.json({ id }, { status: 201 });
});
