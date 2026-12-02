import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { fromDateOnly, parseFlexibleDate, toDateOnly } from '@/lib/dates';
import { AppError, assertUuid, parseInput } from '@/lib/errors';
import { optionalText, paginationSchema } from '@/lib/list-query';
import type { DbClient } from '@/lib/prisma-client';
import { writeAudit } from '@/modules/audit/service';
import type { AuthContext } from '@/modules/rbac/policy';
import { allowedDepartmentIds, employeeScopeWhere } from './scope';

type Tx = Prisma.TransactionClient;

export const EMPLOYMENT_STATUSES = ['ACTIVE', 'INACTIVE', 'RESIGNED'] as const;
export type EmploymentStatusValue = (typeof EMPLOYMENT_STATUSES)[number];

export const employeeCodeSchema = z
  .string()
  .trim()
  .min(1, 'กรุณากรอกรหัสพนักงาน')
  .max(30)
  .regex(/^[A-Za-z0-9._-]+$/, 'รหัสพนักงานใช้ได้เฉพาะ A-Z, a-z, 0-9, จุด, ขีด และขีดล่าง');
const dateSchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const iso = parseFlexibleDate(v);
    if (!iso) ctx.addIssue({ code: 'custom', message: 'วันที่ไม่ถูกต้อง' });
    return iso ?? '';
  });
const optionalNote = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

const fields = {
  firstName: z.string().trim().min(1, 'กรุณากรอกชื่อ').max(100),
  lastName: z.string().trim().min(1, 'กรุณากรอกนามสกุล').max(100),
  nickname: optionalNote(50),
  departmentId: z.uuid(),
  positionId: z.uuid(),
  startDate: dateSchema,
  endDate: dateSchema.nullish(),
  status: z.enum(EMPLOYMENT_STATUSES),
  remarks: optionalNote(1000),
};
export const employeeInput = z.object({ employeeCode: employeeCodeSchema, ...fields });
export const employeeUpdate = z
  .object({ employeeCode: employeeCodeSchema, ...fields })
  .partial()
  .extend({ version: z.number().int().positive() });
export const listEmployeesQuery = paginationSchema.extend({
  search: optionalText,
  departmentId: z
    .uuid()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  positionId: z
    .uuid()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  supervisorId: z
    .uuid()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  status: z
    .enum(EMPLOYMENT_STATUSES)
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

export interface PersonRef {
  id: string;
  employeeCode: string;
  name: string;
}
export interface EmployeeListItem {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  nickname: string | null;
  department: { id: string; name: string };
  position: { id: string; name: string };
  status: EmploymentStatusValue;
  startDate: string;
  endDate: string | null;
  primarySupervisor: PersonRef | null;
  hasPhoto: boolean;
  /** changes whenever the photo changes (cache busting); not a path */
  photoKey: string | null;
  userId: string | null;
  version: number;
}
export interface EmployeeDetail extends EmployeeListItem {
  remarks: string | null;
  additionalSupervisors: (PersonRef & { linkId: string })[];
}

const personName = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`;

const select = {
  id: true,
  employeeCode: true,
  firstName: true,
  lastName: true,
  nickname: true,
  status: true,
  startDate: true,
  endDate: true,
  remarks: true,
  profileImagePath: true,
  version: true,
  department: { select: { id: true, name: true } },
  position: { select: { id: true, name: true } },
  user: { select: { id: true } },
  supervisors: {
    where: { effectiveTo: null },
    orderBy: { effectiveFrom: 'asc' },
    select: {
      id: true,
      isPrimary: true,
      supervisor: { select: { id: true, employeeCode: true, firstName: true, lastName: true } },
    },
  },
} satisfies Prisma.EmployeeSelect;
type Row = Prisma.EmployeeGetPayload<{ select: typeof select }>;

function toDetail(e: Row): EmployeeDetail {
  const ref = (s: Row['supervisors'][number]) => ({
    id: s.supervisor.id,
    employeeCode: s.supervisor.employeeCode,
    name: personName(s.supervisor),
  });
  const primary = e.supervisors.find((s) => s.isPrimary);
  return {
    id: e.id,
    employeeCode: e.employeeCode,
    firstName: e.firstName,
    lastName: e.lastName,
    nickname: e.nickname,
    department: e.department,
    position: e.position,
    status: e.status,
    startDate: fromDateOnly(e.startDate),
    endDate: e.endDate ? fromDateOnly(e.endDate) : null,
    primarySupervisor: primary ? ref(primary) : null,
    hasPhoto: !!e.profileImagePath,
    photoKey: e.profileImagePath
      ? (e.profileImagePath
          .split('/')
          .pop()
          ?.replace(/\.webp$/, '') ?? null)
      : null,
    userId: e.user?.id ?? null,
    version: e.version,
    remarks: e.remarks,
    additionalSupervisors: e.supervisors
      .filter((s) => !s.isPrimary)
      .map((s) => ({ ...ref(s), linkId: s.id })),
  };
}

export async function listEmployees(db: DbClient, ctx: AuthContext, raw: unknown) {
  const q = parseInput(listEmployeesQuery, raw);
  const where: Prisma.EmployeeWhereInput = {
    AND: [
      employeeScopeWhere(ctx),
      q.departmentId ? { departmentId: q.departmentId } : {},
      q.positionId ? { positionId: q.positionId } : {},
      q.status ? { status: q.status } : {},
      q.supervisorId
        ? { supervisors: { some: { supervisorEmployeeId: q.supervisorId, effectiveTo: null } } }
        : {},
      q.search
        ? {
            OR: (['employeeCode', 'firstName', 'lastName', 'nickname'] as const).map((f) => ({
              [f]: { contains: q.search, mode: 'insensitive' as const },
            })),
          }
        : {},
    ],
  };
  const [rows, total] = await Promise.all([
    db.employee.findMany({
      where,
      select,
      orderBy: { employeeCode: 'asc' },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
    db.employee.count({ where }),
  ]);
  return { items: rows.map((r): EmployeeListItem => toDetail(r)), total };
}

export async function getEmployee(
  db: DbClient | Tx,
  ctx: AuthContext,
  id: string,
): Promise<EmployeeDetail> {
  assertUuid(id);
  const e = await db.employee.findFirst({
    where: { AND: [{ id }, employeeScopeWhere(ctx)] },
    select,
  });
  if (!e) throw new AppError('NOT_FOUND');
  return toDetail(e);
}

export interface EmployeeFieldsToCheck {
  departmentId: string;
  positionId: string;
  startDate: string;
  endDate: string | null;
  status: EmploymentStatusValue;
}

/** Shared business rules for create, update and Excel import. */
export async function assertEmployeeRules(
  tx: Tx,
  ctx: AuthContext,
  f: EmployeeFieldsToCheck,
  current?: { departmentId: string; positionId: string },
): Promise<void> {
  const allowed = allowedDepartmentIds(ctx);
  if (allowed && !allowed.has(f.departmentId)) {
    throw new AppError('FORBIDDEN', 'ไม่สามารถจัดการพนักงานของแผนกที่อยู่นอกขอบเขตสิทธิ์ของคุณ');
  }
  // sequential: parallel queries on one transaction client are unsafe with pg
  const dept = await tx.department.findUnique({
    where: { id: f.departmentId },
    select: { isActive: true },
  });
  const pos = await tx.position.findUnique({
    where: { id: f.positionId },
    select: { isActive: true, departmentId: true },
  });
  // A non-active employee may stay in a department/position that was deactivated after they left.
  const mayStay = (kept: boolean) => kept && f.status !== 'ACTIVE';
  const deptOk = !!dept && (dept.isActive || mayStay(current?.departmentId === f.departmentId));
  const posOk = !!pos && (pos.isActive || mayStay(current?.positionId === f.positionId));
  if (!deptOk)
    throw new AppError('VALIDATION', 'ไม่พบแผนก หรือแผนกถูกปิดใช้งาน', { departmentId: ['ไม่พบแผนก'] });
  if (!pos || !posOk)
    throw new AppError('VALIDATION', 'ไม่พบตำแหน่ง หรือตำแหน่งถูกปิดใช้งาน', {
      positionId: ['ไม่พบตำแหน่ง'],
    });
  if (pos.departmentId && pos.departmentId !== f.departmentId) {
    throw new AppError('VALIDATION', 'ตำแหน่งนี้ไม่อยู่ในแผนกที่เลือก', {
      positionId: ['ตำแหน่งไม่ตรงกับแผนก'],
    });
  }
  if (f.endDate && f.endDate < f.startDate) {
    throw new AppError('VALIDATION', 'วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่มงาน', {
      endDate: ['ต้องไม่ก่อนวันที่เริ่มงาน'],
    });
  }
  if (f.status === 'RESIGNED' && !f.endDate) {
    throw new AppError('VALIDATION', 'พนักงานที่ลาออกต้องระบุวันที่สิ้นสุดการทำงาน', {
      endDate: ['กรุณาระบุวันที่สิ้นสุด'],
    });
  }
}

export async function createEmployee(db: DbClient, ctx: AuthContext, raw: unknown) {
  const input = parseInput(employeeInput, raw);
  return db.$transaction(async (tx) => {
    const endDate = input.endDate || null;
    await assertEmployeeRules(tx, ctx, { ...input, endDate });
    if (await tx.employee.findUnique({ where: { employeeCode: input.employeeCode } })) {
      throw new AppError('CONFLICT', 'รหัสพนักงานนี้ถูกใช้แล้ว', { employeeCode: ['รหัสพนักงานซ้ำ'] });
    }
    const e = await tx.employee.create({
      data: {
        employeeCode: input.employeeCode,
        firstName: input.firstName,
        lastName: input.lastName,
        nickname: input.nickname,
        departmentId: input.departmentId,
        positionId: input.positionId,
        startDate: toDateOnly(input.startDate),
        endDate: endDate ? toDateOnly(endDate) : null,
        status: input.status,
        remarks: input.remarks,
        createdById: ctx.userId,
        updatedById: ctx.userId,
      },
      select: { id: true },
    });
    await writeAudit(tx, {
      userId: ctx.userId,
      action: 'EMPLOYEE_CREATE',
      module: 'employee',
      recordId: e.id,
      newValue: await getEmployee(tx, ctx, e.id),
    });
    return e;
  });
}

export async function updateEmployee(db: DbClient, ctx: AuthContext, id: string, raw: unknown) {
  const input = parseInput(employeeUpdate, raw);
  await db.$transaction(async (tx) => {
    const before = await getEmployee(tx, ctx, id);
    if (before.version !== input.version) throw new AppError('VERSION_CONFLICT');
    const merged = {
      departmentId: input.departmentId ?? before.department.id,
      positionId: input.positionId ?? before.position.id,
      startDate: input.startDate ?? before.startDate,
      endDate: input.endDate === undefined ? before.endDate : input.endDate || null,
      status: input.status ?? before.status,
    };
    await assertEmployeeRules(tx, ctx, merged, {
      departmentId: before.department.id,
      positionId: before.position.id,
    });
    if (input.employeeCode && input.employeeCode !== before.employeeCode) {
      const dup = await tx.employee.findUnique({ where: { employeeCode: input.employeeCode } });
      if (dup)
        throw new AppError('CONFLICT', 'รหัสพนักงานนี้ถูกใช้แล้ว', { employeeCode: ['รหัสพนักงานซ้ำ'] });
    }
    const updated = await tx.employee.updateMany({
      where: { id, version: input.version },
      data: {
        employeeCode: input.employeeCode,
        firstName: input.firstName,
        lastName: input.lastName,
        nickname: input.nickname === undefined ? undefined : input.nickname,
        departmentId: merged.departmentId,
        positionId: merged.positionId,
        startDate: toDateOnly(merged.startDate),
        endDate: merged.endDate ? toDateOnly(merged.endDate) : null,
        status: merged.status,
        remarks: input.remarks === undefined ? undefined : input.remarks,
        version: { increment: 1 },
        updatedById: ctx.userId,
      },
    });
    if (updated.count === 0) throw new AppError('VERSION_CONFLICT');
    await writeAudit(tx, {
      userId: ctx.userId,
      action: 'EMPLOYEE_UPDATE',
      module: 'employee',
      recordId: id,
      previousValue: before,
      newValue: await getEmployee(tx, ctx, id),
    });
  });
}

export async function deleteEmployee(db: DbClient, ctx: AuthContext, id: string) {
  await db.$transaction(async (tx) => {
    const before = await getEmployee(tx, ctx, id);
    const refs = await tx.employee.findUniqueOrThrow({
      where: { id },
      select: {
        user: { select: { id: true } },
        _count: { select: { assignments: true, subordinates: true } },
      },
    });
    if (refs.user || refs._count.assignments > 0 || refs._count.subordinates > 0) {
      throw new AppError(
        'CONFLICT',
        'พนักงานนี้มีประวัติหรือข้อมูลที่เกี่ยวข้อง ไม่สามารถลบได้ กรุณาเปลี่ยนสถานะเป็น Resigned หรือ Inactive แทน',
      );
    }
    await tx.employeeSupervisor.deleteMany({ where: { employeeId: id } });
    await tx.employee.delete({ where: { id } });
    await writeAudit(tx, {
      userId: ctx.userId,
      action: 'EMPLOYEE_DELETE',
      module: 'employee',
      recordId: id,
      previousValue: before,
    });
  });
}
