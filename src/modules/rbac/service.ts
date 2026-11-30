import type { Prisma } from '@/generated/prisma/client';
import { AppError, assertUuid, parseInput } from '@/lib/errors';
import type { DbClient } from '@/lib/prisma-client';
import { writeAudit } from '@/modules/audit/service';
import { SUPER_PERMISSION, type AuthContext } from './policy';
import { createRoleSchema, updateRoleSchema } from './schemas';
import { assertCanGrant, assertSuperAdminActor, lockSuperAdminInvariant } from './grant';
import { assertSuperAdminRemains, SUPER_ADMIN_ROLE } from './super-admin';

type Tx = Prisma.TransactionClient;

export interface RoleListItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  userCount: number;
  permissionCodes: string[];
}

export async function listRoles(db: DbClient): Promise<RoleListItem[]> {
  const rows = await db.role.findMany({
    orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    select: {
      id: true,
      code: true,
      name: true,
      description: true,
      isSystem: true,
      _count: { select: { users: true } },
      permissions: { select: { permission: { select: { code: true } } } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    description: r.description,
    isSystem: r.isSystem,
    userCount: r._count.users,
    permissionCodes: r.permissions.map((p) => p.permission.code).sort(),
  }));
}

async function permissionIdsFor(tx: Tx, codes: string[]): Promise<string[]> {
  const unique = [...new Set(codes)];
  const found = await tx.permission.findMany({
    where: { code: { in: unique } },
    select: { id: true, code: true },
  });
  if (found.length !== unique.length) {
    const known = new Set(found.map((p) => p.code));
    throw new AppError('VALIDATION', 'มีสิทธิ์ที่ไม่รู้จัก', {
      permissionCodes: unique.filter((c) => !known.has(c)),
    });
  }
  return found.map((p) => p.id);
}

async function roleOrThrow(tx: Tx, id: string) {
  assertUuid(id);
  const role = await tx.role.findUnique({
    where: { id },
    include: {
      permissions: { include: { permission: true } },
      _count: { select: { users: true } },
    },
  });
  if (!role) throw new AppError('NOT_FOUND');
  return role;
}

export async function createRole(db: DbClient, actor: AuthContext, raw: unknown) {
  const input = parseInput(createRoleSchema, raw);
  return db.$transaction(async (tx) => {
    if (await tx.role.findUnique({ where: { code: input.code } })) {
      throw new AppError('CONFLICT', 'รหัสบทบาทนี้ถูกใช้แล้ว');
    }
    assertCanGrant(actor, input.permissionCodes);
    const permissionIds = await permissionIdsFor(tx, input.permissionCodes);
    const role = await tx.role.create({
      data: {
        code: input.code,
        name: input.name,
        description: input.description ?? null,
        permissions: { create: permissionIds.map((permissionId) => ({ permissionId })) },
      },
      select: { id: true },
    });
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'ROLE_CREATE',
      module: 'role',
      recordId: role.id,
      newValue: {
        code: input.code,
        name: input.name,
        permissionCodes: [...input.permissionCodes].sort(),
      },
    });
    return role;
  });
}

export async function updateRole(db: DbClient, actor: AuthContext, id: string, raw: unknown) {
  const input = parseInput(updateRoleSchema, raw);
  await db.$transaction(async (tx) => {
    await lockSuperAdminInvariant(tx);
    const role = await roleOrThrow(tx, id);
    const before = role.permissions.map((p) => p.permission.code).sort();
    if (before.includes(SUPER_PERMISSION)) assertSuperAdminActor(actor);

    await tx.role.update({
      where: { id },
      data: { name: input.name, description: input.description },
    });

    if (input.permissionCodes) {
      const after = [...new Set(input.permissionCodes)].sort();
      if (role.code === SUPER_ADMIN_ROLE && !after.includes(SUPER_PERMISSION)) {
        throw new AppError('LAST_SUPER_ADMIN', 'บทบาท Super Admin ต้องมีสิทธิ์ system.all เสมอ');
      }
      const changed = [
        ...after.filter((c) => !before.includes(c)),
        ...before.filter((c) => !after.includes(c)),
      ];
      assertCanGrant(actor, changed);
      const permissionIds = await permissionIdsFor(tx, after);
      await tx.rolePermission.deleteMany({ where: { roleId: id } });
      await tx.rolePermission.createMany({
        data: permissionIds.map((permissionId) => ({ roleId: id, permissionId })),
      });
      if (before.includes(SUPER_PERMISSION) && !after.includes(SUPER_PERMISSION)) {
        await assertSuperAdminRemains(tx);
      }
      if (before.join() !== after.join()) {
        await writeAudit(tx, {
          userId: actor.userId,
          action: 'ROLE_UPDATE_PERMISSIONS',
          module: 'role',
          recordId: id,
          previousValue: before,
          newValue: after,
        });
      }
    }
  });
}

export async function deleteRole(db: DbClient, actor: AuthContext, id: string) {
  await db.$transaction(async (tx) => {
    const role = await roleOrThrow(tx, id);
    if (role.isSystem) throw new AppError('FORBIDDEN', 'ไม่สามารถลบบทบาทของระบบได้');
    if (role._count.users > 0) throw new AppError('CONFLICT', 'บทบาทนี้ยังมีผู้ใช้อยู่');
    await tx.role.delete({ where: { id } });
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'ROLE_DELETE',
      module: 'role',
      recordId: id,
      previousValue: {
        code: role.code,
        name: role.name,
        permissionCodes: role.permissions.map((p) => p.permission.code).sort(),
      },
    });
  });
}
