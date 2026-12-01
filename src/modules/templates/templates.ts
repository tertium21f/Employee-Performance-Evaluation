import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { codeSchema, nextCopyCode } from '@/lib/codes';
import { AppError, assertUuid, parseInput } from '@/lib/errors';
import { activeFilter, optionalText, paginationSchema } from '@/lib/list-query';
import type { DbClient } from '@/lib/prisma-client';
import { writeAudit } from '@/modules/audit/service';
import { can, type AuthContext } from '@/modules/rbac/policy';
import { copyVersionContent } from './copy';

type Tx = Prisma.TransactionClient;
type VersionStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

const optionalUuid = z
  .uuid()
  .optional()
  .or(z.literal('').transform(() => undefined));

export const listTemplatesQuery = paginationSchema.extend({
  search: optionalText,
  active: activeFilter,
  departmentId: optionalUuid,
});

const nullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

const createInput = z.object({
  code: codeSchema,
  name: z.string().trim().min(1, 'กรุณากรอกชื่อแบบประเมิน').max(200),
  description: nullableText(2000),
  departmentIds: z.array(z.uuid()).max(100).default([]),
  positionIds: z.array(z.uuid()).max(200).default([]),
});
const updateInput = z.object({
  updatedAt: z.iso.datetime(),
  code: codeSchema.optional(),
  departmentIds: z.array(z.uuid()).max(100).optional(),
  positionIds: z.array(z.uuid()).max(200).optional(),
  isActive: z.boolean().optional(),
});

export interface TemplateListItem {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  departments: { id: string; name: string }[];
  positions: { id: string; name: string }[];
  latest: { id: string; versionNo: number; status: VersionStatus } | null;
  publishedCount: number;
  updatedAt: string;
}
export interface TemplateDetail {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  departmentIds: string[];
  positionIds: string[];
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  versions: {
    id: string;
    versionNo: number;
    status: VersionStatus;
    publishedAt: string | null;
    publishedBy: string | null;
    updatedAt: string;
    version: number;
  }[];
}

const listSelect = {
  id: true,
  code: true,
  name: true,
  isActive: true,
  updatedAt: true,
  departments: { select: { department: { select: { id: true, name: true } } } },
  positions: { select: { position: { select: { id: true, name: true } } } },
  versions: {
    orderBy: { versionNo: 'desc' },
    select: { id: true, versionNo: true, status: true },
  },
} satisfies Prisma.EvaluationTemplateSelect;

export async function listTemplates(db: DbClient, raw: unknown) {
  const q = parseInput(listTemplatesQuery, raw);
  const where: Prisma.EvaluationTemplateWhereInput = {
    AND: [
      q.active === undefined ? {} : { isActive: q.active },
      q.departmentId
        ? {
            OR: [
              { departments: { some: { departmentId: q.departmentId } } },
              { departments: { none: {} } },
            ],
          }
        : {},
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
    db.evaluationTemplate.findMany({
      where,
      select: listSelect,
      orderBy: [{ code: 'asc' }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
    db.evaluationTemplate.count({ where }),
  ]);
  const items = rows.map((t): TemplateListItem => ({
    id: t.id,
    code: t.code,
    name: t.name,
    isActive: t.isActive,
    departments: t.departments.map((d) => d.department),
    positions: t.positions.map((p) => p.position),
    latest: t.versions[0] ?? null,
    publishedCount: t.versions.filter((v) => v.status === 'PUBLISHED').length,
    updatedAt: t.updatedAt.toISOString(),
  }));
  return { items, total };
}

async function userNames(db: DbClient | Tx, ids: (string | null)[]) {
  const wanted = [...new Set(ids.filter((x): x is string => !!x))];
  const users = wanted.length
    ? await db.user.findMany({
        where: { id: { in: wanted } },
        select: { id: true, displayName: true },
      })
    : [];
  return new Map(users.map((u) => [u.id, u.displayName]));
}

export async function getTemplate(db: DbClient | Tx, id: string): Promise<TemplateDetail> {
  assertUuid(id);
  const t = await db.evaluationTemplate.findUnique({
    where: { id },
    include: {
      departments: { select: { departmentId: true } },
      positions: { select: { positionId: true } },
      versions: { orderBy: { versionNo: 'desc' } },
    },
  });
  if (!t) throw new AppError('NOT_FOUND');
  const names = await userNames(db, [t.createdById, ...t.versions.map((v) => v.publishedById)]);
  return {
    id: t.id,
    code: t.code,
    name: t.name,
    description: t.description,
    isActive: t.isActive,
    departmentIds: t.departments.map((d) => d.departmentId),
    positionIds: t.positions.map((p) => p.positionId),
    createdBy: (t.createdById && names.get(t.createdById)) || null,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
    versions: t.versions.map((v) => ({
      id: v.id,
      versionNo: v.versionNo,
      status: v.status,
      publishedAt: v.publishedAt?.toISOString() ?? null,
      publishedBy: (v.publishedById && names.get(v.publishedById)) || null,
      updatedAt: v.updatedAt.toISOString(),
      version: v.version,
    })),
  };
}

async function assertCodeFree(tx: Tx, code: string, exceptId?: string) {
  const found = await tx.evaluationTemplate.findUnique({ where: { code }, select: { id: true } });
  if (found && found.id !== exceptId) {
    throw new AppError('CONFLICT', 'รหัสแบบประเมินนี้ถูกใช้แล้ว', { code: ['รหัสแบบประเมินซ้ำ'] });
  }
}

async function assertApplicability(tx: Tx, departmentIds: string[], positionIds: string[]) {
  if (
    (await tx.department.count({ where: { id: { in: departmentIds } } })) !==
    new Set(departmentIds).size
  ) {
    throw new AppError('VALIDATION', 'ไม่พบแผนกที่เลือก', { departmentIds: ['ไม่พบแผนก'] });
  }
  if (
    (await tx.position.count({ where: { id: { in: positionIds } } })) !== new Set(positionIds).size
  ) {
    throw new AppError('VALIDATION', 'ไม่พบตำแหน่งที่เลือก', { positionIds: ['ไม่พบตำแหน่ง'] });
  }
}

const links = (departmentIds: string[], positionIds: string[]) => ({
  departments: { create: [...new Set(departmentIds)].map((departmentId) => ({ departmentId })) },
  positions: { create: [...new Set(positionIds)].map((positionId) => ({ positionId })) },
});

export async function createTemplate(db: DbClient, actor: AuthContext, raw: unknown) {
  const input = parseInput(createInput, raw);
  return db.$transaction(async (tx) => {
    await assertCodeFree(tx, input.code);
    await assertApplicability(tx, input.departmentIds, input.positionIds);
    const t = await tx.evaluationTemplate.create({
      data: {
        code: input.code,
        name: input.name,
        description: input.description,
        createdById: actor.userId,
        updatedById: actor.userId,
        ...links(input.departmentIds, input.positionIds),
      },
      select: { id: true },
    });
    const v = await tx.templateVersion.create({
      data: {
        templateId: t.id,
        versionNo: 1,
        name: input.name,
        description: input.description,
        createdById: actor.userId,
        updatedById: actor.userId,
      },
      select: { id: true },
    });
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'TEMPLATE_CREATE',
      module: 'template',
      recordId: t.id,
      newValue: await getTemplate(tx, t.id),
    });
    return { id: t.id, versionId: v.id };
  });
}

export async function updateTemplate(db: DbClient, actor: AuthContext, id: string, raw: unknown) {
  const input = parseInput(updateInput, raw);
  await db.$transaction(async (tx) => {
    const before = await getTemplate(tx, id);
    if (
      input.isActive !== undefined &&
      input.isActive !== before.isActive &&
      !can(actor, 'template.delete')
    ) {
      throw new AppError('FORBIDDEN');
    }
    if (input.code && input.code !== before.code) await assertCodeFree(tx, input.code, id);
    await assertApplicability(tx, input.departmentIds ?? [], input.positionIds ?? []);
    // evaluation_templates has no version column: updated_at is the optimistic lock (D-46)
    const updated = await tx.evaluationTemplate.updateMany({
      where: { id, updatedAt: new Date(input.updatedAt) },
      data: { code: input.code, isActive: input.isActive, updatedById: actor.userId },
    });
    if (updated.count === 0) throw new AppError('VERSION_CONFLICT');
    if (input.departmentIds) {
      await tx.templateDepartment.deleteMany({ where: { templateId: id } });
      await tx.templateDepartment.createMany({
        data: [...new Set(input.departmentIds)].map((departmentId) => ({
          templateId: id,
          departmentId,
        })),
      });
    }
    if (input.positionIds) {
      await tx.templatePosition.deleteMany({ where: { templateId: id } });
      await tx.templatePosition.createMany({
        data: [...new Set(input.positionIds)].map((positionId) => ({ templateId: id, positionId })),
      });
    }
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'TEMPLATE_UPDATE',
      module: 'template',
      recordId: id,
      previousValue: before,
      newValue: await getTemplate(tx, id),
    });
  });
}

export async function deleteTemplate(db: DbClient, actor: AuthContext, id: string) {
  await db.$transaction(async (tx) => {
    const before = await getTemplate(tx, id);
    if (before.versions.some((v) => v.status !== 'DRAFT')) {
      throw new AppError('CONFLICT', 'แบบประเมินนี้เคยเผยแพร่แล้ว ไม่สามารถลบได้ กรุณาปิดใช้งานแทน');
    }
    await tx.templateVersion.deleteMany({ where: { templateId: id } });
    await tx.evaluationTemplate.delete({ where: { id } });
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'TEMPLATE_DELETE',
      module: 'template',
      recordId: id,
      previousValue: before,
    });
  });
}

const COPY_SUFFIX = ' (สำเนา)';

export async function duplicateTemplate(db: DbClient, actor: AuthContext, id: string) {
  return db.$transaction(async (tx) => {
    const src = await getTemplate(tx, id);
    const latest = src.versions[0];
    if (!latest) throw new AppError('CONFLICT', 'แบบประเมินนี้ยังไม่มีเวอร์ชัน');
    const srcVersion = await tx.templateVersion.findUniqueOrThrow({ where: { id: latest.id } });
    const code = await nextCopyCode(
      async (c) =>
        !!(await tx.evaluationTemplate.findUnique({ where: { code: c }, select: { id: true } })),
      src.code,
    );
    const name = `${src.name.slice(0, 200 - COPY_SUFFIX.length)}${COPY_SUFFIX}`;
    const t = await tx.evaluationTemplate.create({
      data: {
        code,
        name,
        description: src.description,
        createdById: actor.userId,
        updatedById: actor.userId,
        ...links(src.departmentIds, src.positionIds),
      },
      select: { id: true },
    });
    const v = await tx.templateVersion.create({
      data: {
        templateId: t.id,
        versionNo: 1,
        name,
        description: srcVersion.description,
        evaluatorInstructions: srcVersion.evaluatorInstructions,
        createdById: actor.userId,
        updatedById: actor.userId,
      },
      select: { id: true },
    });
    await copyVersionContent(tx, latest.id, v.id);
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'TEMPLATE_DUPLICATE',
      module: 'template',
      recordId: t.id,
      newValue: { sourceId: id, sourceVersionId: latest.id, template: await getTemplate(tx, t.id) },
    });
    return { id: t.id, versionId: v.id };
  });
}
