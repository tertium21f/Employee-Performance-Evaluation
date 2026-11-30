import { z } from 'zod';

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export const usernameSchema = z
  .string()
  .transform(normalizeUsername)
  .pipe(z.string().regex(/^[a-z0-9._-]{3,50}$/, 'ใช้ได้เฉพาะ a-z, 0-9, จุด, ขีด และขีดล่าง 3–50 ตัวอักษร'));
