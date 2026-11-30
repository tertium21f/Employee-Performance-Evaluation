import { z } from 'zod';

export const roleCode = z
  .string()
  .trim()
  .regex(/^[A-Z][A-Z0-9_]{1,49}$/, 'รหัสบทบาทต้องเป็น A-Z, 0-9, _ และขึ้นต้นด้วยตัวอักษร');

export const createRoleSchema = z.object({
  code: roleCode,
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).nullish(),
  permissionCodes: z.array(z.string()).default([]),
});

export const updateRoleSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(500).nullish(),
  permissionCodes: z.array(z.string()).optional(),
});
