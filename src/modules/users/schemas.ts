import { z } from 'zod';
import { usernameSchema } from '@/modules/auth/username';

const dataScope = z.enum(['ALL', 'DEPARTMENTS', 'ASSIGNED']);
const id = z.uuid();

const scopeRule = <T extends { dataScope?: string; departmentIds?: string[] }>(v: T) =>
  v.dataScope !== 'DEPARTMENTS' || (v.departmentIds?.length ?? 0) > 0;
const scopeMessage = { path: ['departmentIds'], message: 'ต้องเลือกแผนกอย่างน้อย 1 แผนก' };

export const createUserSchema = z
  .object({
    username: usernameSchema,
    displayName: z.string().trim().min(1).max(200),
    email: z.email().nullish(),
    employeeId: id.nullish(),
    roleIds: z.array(id).min(1, 'ต้องเลือกอย่างน้อย 1 บทบาท'),
    dataScope,
    departmentIds: z.array(id).default([]),
    password: z.string().min(1),
  })
  .refine(scopeRule, scopeMessage);
export type CreateUserInput = z.input<typeof createUserSchema>;

export const updateUserSchema = z
  .object({
    version: z.number().int().positive(),
    displayName: z.string().trim().min(1).max(200).optional(),
    email: z.email().nullish(),
    employeeId: id.nullish(),
    roleIds: z.array(id).min(1).optional(),
    dataScope: dataScope.optional(),
    departmentIds: z.array(id).optional(),
    isActive: z.boolean().optional(),
  })
  .refine(scopeRule, scopeMessage);
export type UpdateUserInput = z.input<typeof updateUserSchema>;

export const resetPasswordSchema = z.object({ password: z.string().min(1) });

export const listUsersQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  active: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
export type ListUsersQuery = z.output<typeof listUsersQuery>;
