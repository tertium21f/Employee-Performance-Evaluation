import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { withAuth } from '@/lib/route';
import { MAX_PHOTO_BYTES } from '@/lib/uploads';
import {
  deleteEmployeePhoto,
  readEmployeePhoto,
  saveEmployeePhoto,
} from '@/modules/organization/photos';

type Params = { id: string };

export const GET = withAuth<Params>({ permission: 'employee.view' }, async (_r, ctx, { id }) => {
  const bytes = await readEmployeePhoto(prisma, ctx, id);
  return new Response(Buffer.from(bytes), {
    headers: {
      'Content-Type': 'image/webp',
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    },
  });
});

export const PUT = withAuth<Params>(
  { permission: 'employee.edit' },
  async (request, ctx, { id }) => {
    // Bodies without a declared length (chunked) would be buffered without a limit.
    const lengthHeader = request.headers.get('content-length');
    if (!lengthHeader) throw new AppError('VALIDATION', 'ไม่สามารถอัปโหลดไฟล์ได้ กรุณาลองใหม่');
    const declared = Number(lengthHeader);
    if (declared > MAX_PHOTO_BYTES + 64 * 1024)
      throw new AppError('VALIDATION', 'ไฟล์รูปต้องมีขนาดไม่เกิน 2 MB');
    const form = await request.formData().catch(() => null);
    const file = form?.get('file');
    if (!(file instanceof File)) throw new AppError('VALIDATION', 'กรุณาเลือกไฟล์รูป');
    if (file.size > MAX_PHOTO_BYTES) throw new AppError('VALIDATION', 'ไฟล์รูปต้องมีขนาดไม่เกิน 2 MB');
    await saveEmployeePhoto(prisma, ctx, id, new Uint8Array(await file.arrayBuffer()));
    return new Response(null, { status: 204 });
  },
);

export const DELETE = withAuth<Params>({ permission: 'employee.edit' }, async (_r, ctx, { id }) => {
  await deleteEmployeePhoto(prisma, ctx, id);
  return new Response(null, { status: 204 });
});
