import type { Prisma } from '@/generated/prisma/client';
import { AppError, assertUuid, parseInput } from '@/lib/errors';
import type { DbClient } from '@/lib/prisma-client';
import { writeAudit } from '@/modules/audit/service';
import { assertPasswordPolicy } from '@/modules/auth/account-service';
import { hashPassword } from '@/modules/auth/password';
import type { AuthContext } from '@/modules/rbac/policy';
import {
  assertCanGrant,
  assertSuperAdminActor,
  lockSuperAdminInvariant,
  permissionCodesOfRoles,
} from '@/modules/rbac/grant';
import { can } from '@/modules/rbac/policy';
import { assertSuperAdminRemains, isActiveSuperAdmin } from '@/modules/rbac/super-admin';
import { createUserSchema, updateUserSchema, type ListUsersQuery } from './schemas';

type Tx = Prisma.TransactionClient;

export interface UserListItem {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  isActive: boolean;
  dataScope: 'ALL' | 'DEPARTMENTS' | 'ASSIGNED';
  roles: { id: string; code: string; name: string }[];
  employee: { id: string; employeeCode: string; name: string } | null;
  lastLoginAt: string | null;
  departmentIds: string[];
  version: number;
}

const userSelect = {
  id: true,
  username: true,
  displayName: true,
  email: true,
  isActive: true,
  dataScope: true,
  lastLoginAt: true,
  version: true,
  roles: { select: { role: { select: { id: true, code: true, name: true } } } },
  employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true } },
  departmentScopes: { select: { departmentId: true } },
} satisfies Prisma.UserSelect;

type UserRow = Prisma.UserGetPayload<{ select: typeof userSelect }>;

function toItem(u: UserRow): UserListItem {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    email: u.email,
    isActive: u.isActive,
    dataScope: u.dataScope,
    roles: u.roles.map((r) => r.role),
    employee: u.employee
      ? {
          id: u.employee.id,
          employeeCode: u.employee.employeeCode,
          name: `${u.employee.firstName} ${u.employee.lastName}`,
        }
      : null,
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    departmentIds: u.departmentScopes.map((d) => d.departmentId),
    version: u.version,
  };
}

export async function listUsers(db: DbClient, q: ListUsersQuery) {
  const where: Prisma.UserWhereInput = {
    ...(q.active === undefined ? {} : { isActive: q.active }),
    ...(q.search
      ? {
          OR: [
            { username: { contains: q.search, mode: 'insensitive' } },
            { displayName: { contains: q.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
  const [rows, total] = await db.$transaction([
    db.user.findMany({
      where,
      select: userSelect,
      orderBy: { username: 'asc' },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
    db.user.count({ where }),
  ]);
  return { items: rows.map(toItem), total };
}

export async function getUser(db: DbClient | Tx, id: string) {
  assertUuid(id);
  const u = await db.user.findUnique({ where: { id }, select: userSelect });
  if (!u) throw new AppError('NOT_FOUND');
  return toItem(u);
}

async function assertRolesExist(tx: Tx, roleIds: string[]) {
  const found = await tx.role.count({ where: { id: { in: roleIds } } });
  if (found !== new Set(roleIds).size) throw new AppError('VALIDATION', 'ไม่พบบทบาทที่เลือก');
}

async function assertEmployeeFree(tx: Tx, employeeId: string | null | undefined, userId?: string) {
  if (!employeeId) return;
  const linked = await tx.user.findFirst({
    where: { employeeId, NOT: userId ? { id: userId } : undefined },
  });
  if (linked) throw new AppError('CONFLICT', 'พนักงานคนนี้มีบัญชีผู้ใช้อยู่แล้ว');
}

export async function createUser(db: DbClient, actor: AuthContext, raw: unknown) {
  const input = parseInput(createUserSchema, raw);
  await assertPasswordPolicy(db, input.password, input.username);
  const passwordHash = await hashPassword(input.password);

  return db.$transaction(async (tx) => {
    if (await tx.user.findUnique({ where: { username: input.username } })) {
      throw new AppError('CONFLICT', 'ชื่อผู้ใช้นี้ถูกใช้แล้ว');
    }
    await assertRolesExist(tx, input.roleIds);
    assertCanGrant(actor, await permissionCodesOfRoles(tx, input.roleIds));
    await assertEmployeeFree(tx, input.employeeId);
    const user = await tx.user.create({
      data: {
        username: input.username,
        displayName: input.displayName,
        email: input.email ?? null,
        employeeId: input.employeeId ?? null,
        dataScope: input.dataScope,
        passwordHash,
        mustChangePassword: true,
        createdById: actor.userId,
        updatedById: actor.userId,
        roles: { create: input.roleIds.map((roleId) => ({ roleId })) },
        departmentScopes: { create: input.departmentIds.map((departmentId) => ({ departmentId })) },
      },
      select: { id: true },
    });
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'USER_CREATE',
      module: 'user',
      recordId: user.id,
      newValue: await getUser(tx, user.id),
    });
    return user;
  });
}

export async function updateUser(db: DbClient, actor: AuthContext, id: string, raw: unknown) {
  const input = parseInput(updateUserSchema, raw);
  await db.$transaction(async (tx) => {
    await lockSuperAdminInvariant(tx);
    const before = await getUser(tx, id);
    if (before.version !== input.version) throw new AppError('VERSION_CONFLICT');
    const wasSuperAdmin = await isActiveSuperAdmin(tx, id);
    if (wasSuperAdmin) assertSuperAdminActor(actor);

    const rolesChanged =
      input.roleIds !== undefined &&
      [...input.roleIds].sort().join() !==
        before.roles
          .map((r) => r.id)
          .sort()
          .join();
    const activeChanged = input.isActive !== undefined && input.isActive !== before.isActive;
    if (activeChanged && !can(actor, 'user.delete')) throw new AppError('FORBIDDEN');
    if (input.roleIds) await assertRolesExist(tx, input.roleIds);
    if (rolesChanged && input.roleIds) {
      assertCanGrant(actor, await permissionCodesOfRoles(tx, input.roleIds));
    }
    if (input.employeeId !== undefined) await assertEmployeeFree(tx, input.employeeId, id);
    const scope = input.dataScope ?? before.dataScope;
    const departments = input.departmentIds ?? before.departmentIds;
    if (scope === 'DEPARTMENTS' && departments.length === 0) {
      throw new AppError('VALIDATION', 'ต้องเลือกแผนกอย่างน้อย 1 แผนก');
    }

    const updated = await tx.user.updateMany({
      where: { id, version: input.version },
      data: {
        displayName: input.displayName,
        email: input.email,
        employeeId: input.employeeId,
        dataScope: input.dataScope,
        isActive: input.isActive,
        version: { increment: 1 },
        updatedById: actor.userId,
        ...(rolesChanged || activeChanged ? { sessionVersion: { increment: 1 } } : {}),
      },
    });
    if (updated.count === 0) throw new AppError('VERSION_CONFLICT');

    if (rolesChanged && input.roleIds) {
      await tx.userRole.deleteMany({ where: { userId: id } });
      await tx.userRole.createMany({
        data: input.roleIds.map((roleId) => ({ userId: id, roleId })),
      });
    }
    if (input.departmentIds) {
      await tx.userDepartmentScope.deleteMany({ where: { userId: id } });
      await tx.userDepartmentScope.createMany({
        data: input.departmentIds.map((departmentId) => ({ userId: id, departmentId })),
      });
    }
    if (wasSuperAdmin && (rolesChanged || activeChanged)) await assertSuperAdminRemains(tx);

    const after = await getUser(tx, id);
    const audit = { userId: actor.userId, module: 'user', recordId: id };
    await writeAudit(tx, {
      ...audit,
      action: 'USER_UPDATE',
      previousValue: before,
      newValue: after,
    });
    if (rolesChanged) {
      await writeAudit(tx, {
        ...audit,
        action: 'USER_ROLES_CHANGE',
        previousValue: before.roles.map((r) => r.code).sort(),
        newValue: after.roles.map((r) => r.code).sort(),
      });
    }
    if (activeChanged) {
      await writeAudit(tx, {
        ...audit,
        action: input.isActive ? 'USER_ACTIVATE' : 'USER_DEACTIVATE',
      });
    }
  });
}

export async function resetPassword(
  db: DbClient,
  actor: AuthContext,
  id: string,
  newPassword: string,
) {
  assertUuid(id);
  const user = await db.user.findUnique({ where: { id }, select: { username: true } });
  if (!user) throw new AppError('NOT_FOUND');
  if (await db.$transaction((tx) => isActiveSuperAdmin(tx, id))) assertSuperAdminActor(actor);
  await assertPasswordPolicy(db, newPassword, user.username);
  const passwordHash = await hashPassword(newPassword);
  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id },
      data: {
        passwordHash,
        mustChangePassword: true,
        passwordChangedAt: new Date(),
        sessionVersion: { increment: 1 },
        version: { increment: 1 },
        updatedById: actor.userId,
      },
    });
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'USER_RESET_PASSWORD',
      module: 'user',
      recordId: id,
    });
  });
}
