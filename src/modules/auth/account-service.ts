import { z } from 'zod';
import { AppError } from '@/lib/errors';
import type { DbClient } from '@/lib/prisma-client';
import { writeAudit } from '@/modules/audit/service';
import type { AuthContext } from '@/modules/rbac/policy';
import { getSetting } from '@/modules/settings/service';
import { hashPassword, verifyPassword } from './password';
import { passwordSchema } from './password-policy';

export const changePasswordBody = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(1),
});

/** Validates a new password against the configured policy; throws AppError VALIDATION. */
export async function assertPasswordPolicy(db: DbClient, password: string, username: string) {
  const minLength = await getSetting(db, 'auth.passwordMinLength');
  const parsed = passwordSchema(minLength, username).safeParse(password);
  if (!parsed.success) {
    throw new AppError('VALIDATION', parsed.error.issues[0]?.message, {
      newPassword: parsed.error.issues.map((i) => i.message),
    });
  }
}

export async function changeOwnPassword(
  db: DbClient,
  ctx: AuthContext,
  input: z.infer<typeof changePasswordBody>,
): Promise<void> {
  const user = await db.user.findUnique({
    where: { id: ctx.userId },
    select: { passwordHash: true },
  });
  if (!user || !(await verifyPassword(user.passwordHash, input.currentPassword))) {
    throw new AppError('INVALID_PASSWORD');
  }
  if (input.newPassword === input.currentPassword) {
    throw new AppError('VALIDATION', 'รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม');
  }
  await assertPasswordPolicy(db, input.newPassword, ctx.username);
  const passwordHash = await hashPassword(input.newPassword);

  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: ctx.userId },
      data: {
        passwordHash,
        mustChangePassword: false,
        passwordChangedAt: new Date(),
        sessionVersion: { increment: 1 },
        updatedById: ctx.userId,
      },
    });
    await writeAudit(tx, {
      userId: ctx.userId,
      action: 'PASSWORD_CHANGE',
      module: 'user',
      recordId: ctx.userId,
    });
  });
}
