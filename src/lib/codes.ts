import { z } from 'zod';

/** Codes for master data (departments, positions, categories, questions): upper-cased, 1–30 chars. */
export const codeSchema = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .pipe(
    z.string().regex(/^[A-Z0-9][A-Z0-9_-]{0,29}$/, 'รหัสใช้ได้เฉพาะ A-Z, 0-9, - และ _ ไม่เกิน 30 ตัว'),
  );

export const CODE_MAX_LENGTH = 30;
