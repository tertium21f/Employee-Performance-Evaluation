import sharp from 'sharp';
import { AppError } from '@/lib/errors';
import type { DbClient } from '@/lib/prisma-client';
import {
  detectImageKind,
  MAX_PHOTO_BYTES,
  readUpload,
  removeUpload,
  writeUpload,
} from '@/lib/uploads';
import { writeAudit } from '@/modules/audit/service';
import type { AuthContext } from '@/modules/rbac/policy';
import { assertEmployeeInScope } from './scope';

const SIZE = 512;

/**
 * Stores a profile photo (D-31): validated by magic bytes, re-encoded to a square WebP, which
 * also drops EXIF/GPS metadata. The old file is removed only after the database update commits.
 */
export async function saveEmployeePhoto(
  db: DbClient,
  ctx: AuthContext,
  employeeId: string,
  bytes: Uint8Array,
) {
  await assertEmployeeInScope(db, ctx, employeeId);
  if (bytes.byteLength > MAX_PHOTO_BYTES)
    throw new AppError('VALIDATION', 'ไฟล์รูปต้องมีขนาดไม่เกิน 2 MB');
  if (!detectImageKind(bytes)) throw new AppError('VALIDATION', 'รองรับเฉพาะไฟล์ JPEG, PNG หรือ WebP');

  let webp: Buffer;
  try {
    webp = await sharp(Buffer.from(bytes), { limitInputPixels: 40_000_000 })
      .rotate()
      .resize(SIZE, SIZE, { fit: 'cover' })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new AppError('VALIDATION', 'ไม่สามารถอ่านไฟล์รูปได้');
  }
  const path = await writeUpload('employees', 'webp', new Uint8Array(webp));

  let previous: string | null = null;
  try {
    await db.$transaction(async (tx) => {
      const before = await tx.employee.findUniqueOrThrow({
        where: { id: employeeId },
        select: { profileImagePath: true },
      });
      previous = before.profileImagePath;
      await tx.employee.update({
        where: { id: employeeId },
        data: { profileImagePath: path, updatedById: ctx.userId },
      });
      await writeAudit(tx, {
        userId: ctx.userId,
        action: 'EMPLOYEE_PHOTO_UPDATE',
        module: 'employee',
        recordId: employeeId,
      });
    });
  } catch (e) {
    await removeUpload(path);
    throw e;
  }
  await removeUpload(previous);
}

export async function readEmployeePhoto(
  db: DbClient,
  ctx: AuthContext,
  employeeId: string,
): Promise<Uint8Array> {
  await assertEmployeeInScope(db, ctx, employeeId);
  const e = await db.employee.findUniqueOrThrow({
    where: { id: employeeId },
    select: { profileImagePath: true },
  });
  const bytes = e.profileImagePath ? await readUpload(e.profileImagePath) : null;
  if (!bytes) throw new AppError('NOT_FOUND');
  return bytes;
}

export async function deleteEmployeePhoto(db: DbClient, ctx: AuthContext, employeeId: string) {
  await assertEmployeeInScope(db, ctx, employeeId);
  const previous = await db.$transaction(async (tx) => {
    const e = await tx.employee.findUniqueOrThrow({
      where: { id: employeeId },
      select: { profileImagePath: true },
    });
    await tx.employee.update({
      where: { id: employeeId },
      data: { profileImagePath: null, updatedById: ctx.userId },
    });
    await writeAudit(tx, {
      userId: ctx.userId,
      action: 'EMPLOYEE_PHOTO_UPDATE',
      module: 'employee',
      recordId: employeeId,
      newValue: { removed: true },
    });
    return e.profileImagePath;
  });
  await removeUpload(previous);
}
