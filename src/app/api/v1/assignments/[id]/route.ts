import { z } from 'zod';
import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { updateAssignment } from '@/modules/assignments/service';

export const PATCH = withAuth<{ id: string }>(
  { permission: 'assignment.edit' },
  async (request, ctx, { id }) => {
    await updateAssignment(prisma, ctx, id, await parseJson(request, z.unknown()));
    return new Response(null, { status: 204 });
  },
);
