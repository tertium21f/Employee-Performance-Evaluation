import { prisma } from '@/lib/db';
import { parseJson } from '@/lib/http';
import { withAuth } from '@/lib/route';
import { changeOwnPassword, changePasswordBody } from '@/modules/auth/account-service';

export const POST = withAuth({ allowPasswordChange: true }, async (request, ctx) => {
  const body = await parseJson(request, changePasswordBody);
  await changeOwnPassword(prisma, ctx, body);
  return new Response(null, { status: 204 });
});
