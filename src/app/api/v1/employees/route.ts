import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseInput } from '@/lib/errors';
import { parseJson } from '@/lib/http';
import { searchParamsToObject } from '@/lib/list-query';
import { withAuth } from '@/lib/route';
import {
  createEmployee,
  listEmployees,
  listEmployeesQuery,
} from '@/modules/organization/employees';

export const GET = withAuth({ permission: 'employee.view' }, async (request, ctx) => {
  const raw = searchParamsToObject(new URL(request.url).searchParams);
  const q = parseInput(listEmployeesQuery, raw);
  const { items, total } = await listEmployees(prisma, ctx, raw);
  return Response.json({ data: items, meta: { page: q.page, pageSize: q.pageSize, total } });
});

export const POST = withAuth({ permission: 'employee.create' }, async (request, ctx) => {
  const { id } = await createEmployee(prisma, ctx, await parseJson(request, z.unknown()));
  return Response.json({ id }, { status: 201 });
});
