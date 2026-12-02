import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { withAuth } from '@/lib/route';
import { MAX_PHOTO_BYTES } from '@/lib/uploads';
import { readLogo, removeLogo, saveLogo } from '@/modules/settings/admin';

/** Any signed-in user may see the logo (it is shown in the sidebar). */
export const GET = withAuth({}, async () => {
  const bytes = await readLogo(prisma);
  if (!bytes) throw new AppError('NOT_FOUND');
  return new Response(Buffer.from(bytes), {
    headers: {
      'Content-Type': 'image/webp',
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    },
  });
});

export const POST = withAuth({ permission: 'settings.edit' }, async (request, ctx) => {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > MAX_PHOTO_BYTES + 64 * 1024)
    throw new AppError('VALIDATION', 'ไฟล์รูปต้องมีขนาดไม่เกิน 2 MB');
  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) throw new AppError('VALIDATION', 'กรุณาเลือกไฟล์รูป');
  if (file.size > MAX_PHOTO_BYTES) throw new AppError('VALIDATION', 'ไฟล์รูปต้องมีขนาดไม่เกิน 2 MB');
  await saveLogo(prisma, ctx, new Uint8Array(await file.arrayBuffer()));
  return new Response(null, { status: 204 });
});

export const DELETE = withAuth({ permission: 'settings.edit' }, async (_request, ctx) => {
  await removeLogo(prisma, ctx);
  return new Response(null, { status: 204 });
});
