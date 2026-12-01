import { z } from 'zod';
import { AppError } from './errors';

/** Codes for master data (departments, positions, categories, questions): upper-cased, 1–30 chars. */
export const codeSchema = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .pipe(
    z.string().regex(/^[A-Z0-9][A-Z0-9_-]{0,29}$/, 'รหัสใช้ได้เฉพาะ A-Z, 0-9, - และ _ ไม่เกิน 30 ตัว'),
  );

export const CODE_MAX_LENGTH = 30;

/** `<base>-COPY`, then `-COPY-2`, `-COPY-3`… — the base is cut so the result stays within 30 chars. */
export async function nextCopyCode(
  exists: (code: string) => Promise<boolean>,
  base: string,
): Promise<string> {
  for (let n = 1; n < 1000; n++) {
    const suffix = n === 1 ? '-COPY' : `-COPY-${n}`;
    const candidate = `${base.slice(0, CODE_MAX_LENGTH - suffix.length)}${suffix}`;
    if (!(await exists(candidate))) return candidate;
  }
  throw new AppError('CONFLICT', 'ไม่สามารถสร้างรหัสสำเนาได้');
}
