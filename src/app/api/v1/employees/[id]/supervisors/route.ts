import { z } from 'zod';
import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import {
  addAdditionalSupervisor,
  setPrimarySupervisor,
  supervisorHistory,
} from '@/modules/organization/supervisors';

type Params = { id: string };

const body = z.object({
  supervisorEmployeeId: z.uuid().nullable(),
  isPrimary: z.boolean(),
  reason: z.string().trim().max(500).optional(),
});

export const GET = withAuth<Params>({ permission: 'employee.view' }, async (_r, ctx, { id }) =>
  Response.json({ data: await supervisorHistory(prisma, ctx, id) }),
);

export const POST = withAuth<Params>(
  { permission: 'employee.edit' },
  async (request, ctx, { id }) => {
    const input = await parseJson(request, body);
    if (input.isPrimary) {
      await setPrimarySupervisor(prisma, ctx, id, input.supervisorEmployeeId, input.reason);
    } else {
      if (!input.supervisorEmployeeId) throw new AppError('VALIDATION', 'กรุณาเลือกหัวหน้างาน');
      await addAdditionalSupervisor(prisma, ctx, id, input.supervisorEmployeeId);
    }
    return new Response(null, { status: 204 });
  },
);
