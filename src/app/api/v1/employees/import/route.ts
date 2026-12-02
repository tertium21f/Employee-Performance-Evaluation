import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { withAuth } from '@/lib/route';
import { createImportPreview, MAX_IMPORT_BYTES } from '@/modules/organization/import/service';

export const POST = withAuth({ permission: 'employee.import' }, async (request, ctx) => {
  // Bodies without a declared length (chunked) would be buffered without a limit.
  const lengthHeader = request.headers.get('content-length');
  if (!lengthHeader) throw new AppError('VALIDATION', 'ไม่สามารถอัปโหลดไฟล์ได้ กรุณาลองใหม่');
  const declared = Number(lengthHeader);
  if (declared > MAX_IMPORT_BYTES + 64 * 1024)
    throw new AppError('VALIDATION', 'ไฟล์ต้องมีขนาดไม่เกิน 2 MB');
  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) throw new AppError('VALIDATION', 'กรุณาเลือกไฟล์ Excel');
  if (file.size > MAX_IMPORT_BYTES) throw new AppError('VALIDATION', 'ไฟล์ต้องมีขนาดไม่เกิน 2 MB');
  const { batchId } = await createImportPreview(prisma, ctx, {
    name: file.name,
    bytes: new Uint8Array(await file.arrayBuffer()),
  });
  return Response.json({ batchId }, { status: 201 });
});
