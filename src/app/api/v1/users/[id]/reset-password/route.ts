import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { resetPasswordSchema } from '@/modules/users/schemas';
import { resetPassword } from '@/modules/users/service';

export const POST = withAuth<{ id: string }>(
  { permission: 'user.edit' },
  async (request, ctx, { id }) => {
    const { password } = await parseJson(request, resetPasswordSchema);
    await resetPassword(prisma, ctx, id, password);
    return new Response(null, { status: 204 });
  },
);
