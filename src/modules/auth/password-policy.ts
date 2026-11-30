import { z } from 'zod';

export const PASSWORD_MAX_LENGTH = 128;

/** D-11: minimum length from the `auth.passwordMinLength` setting; never equal to the username. */
export function passwordSchema(minLength: number, username?: string) {
  return z
    .string()
    .min(minLength, `รหัสผ่านต้องมีอย่างน้อย ${minLength} ตัวอักษร`)
    .max(PASSWORD_MAX_LENGTH, `รหัสผ่านต้องไม่เกิน ${PASSWORD_MAX_LENGTH} ตัวอักษร`)
    .refine((p) => !username || p.toLowerCase() !== username.toLowerCase(), {
      message: 'รหัสผ่านต้องไม่เหมือนชื่อผู้ใช้',
    });
}
