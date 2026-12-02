import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { searchParamsToObject } from '@/lib/list-query';
import { withAuth } from '@/lib/route';
import {
  createDepartment,
  listDepartments,
  listDepartmentsQuery,
} from '@/modules/organization/departments';
import { parseInput } from '@/lib/errors';

export const GET = withAuth({ permission: 'department.view' }, async (request) => {
  const raw = searchParamsToObject(new URL(request.url).searchParams);
  const q = parseInput(listDepartmentsQuery, raw);
  const { items, total } = await listDepartments(prisma, raw);
  return Response.json({ data: items, meta: { page: q.page, pageSize: q.pageSize, total } });
});

export const POST = withAuth({ permission: 'department.create' }, async (request, ctx) => {
  const { id } = await createDepartment(prisma, ctx, await parseJson(request, z.unknown()));
  return Response.json({ id }, { status: 201 });
});
