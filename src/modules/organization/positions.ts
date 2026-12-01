import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { AppError, assertUuid, parseInput } from '@/lib/errors';
import { optionalText, paginationSchema } from '@/lib/list-query';
import type { DbClient } from '@/lib/prisma-client';
import { writeAudit } from '@/modules/audit/service';
import { can, type AuthContext } from '@/modules/rbac/policy';
import { codeSchema as orgCode } from '@/lib/codes';

type Tx = Prisma.TransactionClient;

const fields = {
  name: z.string().trim().min(1).max(200),
  departmentId: z.uuid().nullable(),
  sortOrder: z.coerce.number().int().min(0).max(9999).optional(),
};
export const positionInput = z.object({ code: orgCode, ...fields });
export const positionUpdate = z.object({
  version: z.number().int().positive(),
  code: orgCode.optional(),
  name: fields.name.optional(),
  departmentId: fields.departmentId.optional(),
  sortOrder: fields.sortOrder,
  isActive: z.boolean().optional(),
});
export const listPositionsQuery = paginationSchema.extend({
  search: optionalText,
  active: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  departmentId: z
    .uuid()
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

export interface PositionItem {
  id: string;
  code: string;
  name: string;
  departmentId: string | null;
  departmentName: string | null;
  sortOrder: number;
  isActive: boolean;
  employeeCount: number;
  version: number;
}

const select = {
  id: true,
  code: true,
  name: true,
  sortOrder: true,
  isActive: true,
  version: true,
  departmentId: true,
  department: { select: { name: true } },
  _count: { select: { employees: true } },
} satisfies Prisma.PositionSelect;

function toItem(p: Prisma.PositionGetPayload<{ select: typeof select }>): PositionItem {
  return {
    id: p.id,
    code: p.code,
    name: p.name,
    departmentId: p.departmentId,
    departmentName: p.department?.name ?? null,
    sortOrder: p.sortOrder,
    isActive: p.isActive,
    employeeCount: p._count.employees,
    version: p.version,
  };
}

export async function listPositions(db: DbClient, raw: unknown) {
  const q = parseInput(listPositionsQuery, raw);
  const where: Prisma.PositionWhereInput = {
    AND: [
      q.active === undefined ? {} : { isActive: q.active },
      q.departmentId ? { OR: [{ departmentId: q.departmentId }, { departmentId: null }] } : {},
      q.search
        ? {
            OR: [
              { code: { contains: q.search, mode: 'insensitive' } },
              { name: { contains: q.search, mode: 'insensitive' } },
            ],
          }
        : {},
    ],
  };
  const [rows, total] = await Promise.all([
    db.position.findMany({
      where,
      select,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
    db.position.count({ where }),
  ]);
  return { items: rows.map(toItem), total };
}

export async function getPosition(db: DbClient | Tx, id: string): Promise<PositionItem> {
  assertUuid(id);
  const p = await db.position.findUnique({ where: { id }, select });
  if (!p) throw new AppError('NOT_FOUND');
  return toItem(p);
}

async function assertActiveDepartment(tx: Tx, departmentId: string | null | undefined) {
  if (!departmentId) return;
  const ok = await tx.department.count({ where: { id: departmentId, isActive: true } });
  if (!ok)
    throw new AppError('VALIDATION', 'ไม่พบแผนก หรือแผนกถูกปิดใช้งาน', { departmentId: ['ไม่พบแผนก'] });
}

async function assertCodeFree(tx: Tx, code: string, exceptId?: string) {
  const found = await tx.position.findUnique({ where: { code } });
  if (found && found.id !== exceptId) throw new AppError('CONFLICT', 'รหัสตำแหน่งนี้ถูกใช้แล้ว');
}

export async function createPosition(db: DbClient, actor: AuthContext, raw: unknown) {
  const input = parseInput(positionInput, raw);
  return db.$transaction(async (tx) => {
    await assertCodeFree(tx, input.code);
    await assertActiveDepartment(tx, input.departmentId);
    const p = await tx.position.create({
      data: {
        code: input.code,
        name: input.name,
        departmentId: input.departmentId,
        sortOrder: input.sortOrder ?? 0,
        createdById: actor.userId,
        updatedById: actor.userId,
      },
      select: { id: true },
    });
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'POSITION_CREATE',
      module: 'position',
      recordId: p.id,
      newValue: await getPosition(tx, p.id),
    });
    return p;
  });
}

export async function updatePosition(db: DbClient, actor: AuthContext, id: string, raw: unknown) {
  const input = parseInput(positionUpdate, raw);
  await db.$transaction(async (tx) => {
    const before = await getPosition(tx, id);
    if (before.version !== input.version) throw new AppError('VERSION_CONFLICT');
    if (input.code && input.code !== before.code) await assertCodeFree(tx, input.code, id);
    const activeChanged = input.isActive !== undefined && input.isActive !== before.isActive;
    if (activeChanged && !can(actor, 'position.delete')) throw new AppError('FORBIDDEN');
    if (input.departmentId !== undefined && input.departmentId !== before.departmentId) {
      await assertActiveDepartment(tx, input.departmentId);
      if (input.departmentId) {
        const elsewhere = await tx.employee.count({
          where: { positionId: id, departmentId: { not: input.departmentId } },
        });
        if (elsewhere > 0) {
          throw new AppError('CONFLICT', 'มีพนักงานแผนกอื่นใช้ตำแหน่งนี้อยู่ ไม่สามารถย้ายแผนกได้');
        }
      }
    }
    if (activeChanged && input.isActive === false) {
      const active = await tx.employee.count({ where: { positionId: id, status: 'ACTIVE' } });
      if (active > 0) throw new AppError('CONFLICT', 'ยังมีพนักงานที่ใช้งานอยู่ในตำแหน่งนี้');
    }
    const updated = await tx.position.updateMany({
      where: { id, version: input.version },
      data: {
        code: input.code,
        name: input.name,
        departmentId: input.departmentId,
        sortOrder: input.sortOrder,
        isActive: input.isActive,
        version: { increment: 1 },
        updatedById: actor.userId,
      },
    });
    if (updated.count === 0) throw new AppError('VERSION_CONFLICT');
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'POSITION_UPDATE',
      module: 'position',
      recordId: id,
      previousValue: before,
      newValue: await getPosition(tx, id),
    });
  });
}

export async function deletePosition(db: DbClient, actor: AuthContext, id: string) {
  await db.$transaction(async (tx) => {
    const before = await getPosition(tx, id);
    const refs = await tx.position.findUniqueOrThrow({
      where: { id },
      select: {
        _count: {
          select: { employees: true, questions: true, templates: true, periodRules: true },
        },
      },
    });
    const snapshots = await tx.evaluation.count({ where: { positionId: id } });
    if (snapshots > 0 || Object.values(refs._count).some((n) => n > 0)) {
      throw new AppError('CONFLICT', 'ตำแหน่งนี้ถูกใช้งานอยู่ ไม่สามารถลบได้ กรุณาปิดใช้งานแทน');
    }
    await tx.position.delete({ where: { id } });
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'POSITION_DELETE',
      module: 'position',
      recordId: id,
      previousValue: before,
    });
  });
}
