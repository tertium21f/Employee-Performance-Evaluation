import { createPrismaClient, type DbClient } from '@/lib/prisma-client';

export function testDb(): DbClient {
  return createPrismaClient(process.env.DATABASE_URL);
}

/**
 * Tests never truncate: audit_logs is append-only and TRUNCATE ... CASCADE would reach it via
 * users. Each run starts from a fresh schema (global-setup) and helpers generate unique keys.
 */
let seq = 0;
export const next = () => `${Date.now().toString(36)}${(seq++).toString(36)}`;

export async function makeEmployee(db: DbClient, overrides: { code?: string } = {}) {
  const dept = await db.department.create({ data: { code: `D${next()}`, name: 'Warehouse' } });
  const pos = await db.position.create({
    data: { code: `P${next()}`, name: 'Picker', departmentId: dept.id },
  });
  return db.employee.create({
    data: {
      employeeCode: overrides.code ?? `E${next()}`,
      firstName: 'สมชาย',
      lastName: 'ใจดี',
      departmentId: dept.id,
      positionId: pos.id,
      startDate: new Date('2024-01-01'),
    },
  });
}

export async function makeUser(db: DbClient) {
  return db.user.create({
    data: { username: `u${next()}`, displayName: 'Supervisor', passwordHash: 'x' },
  });
}

export async function makeDraftTemplate(db: DbClient) {
  const template = await db.evaluationTemplate.create({
    data: { code: `T${next()}`, name: 'แบบประเมินพนักงานจัดสินค้า' },
  });
  const version = await db.templateVersion.create({
    data: { templateId: template.id, versionNo: 1, name: template.name },
  });
  const section = await db.templateSection.create({
    data: { templateVersionId: version.id, sortOrder: 1, title: 'Common', weight: 100 },
  });
  const question = await db.templateQuestion.create({
    data: {
      sectionId: section.id,
      sortOrder: 1,
      code: 'Q1',
      title: 'ความรับผิดชอบ',
      type: 'RATING',
      weight: 100,
    },
  });
  return { template, version, section, question };
}

export async function makePeriod(db: DbClient) {
  return db.evaluationPeriod.create({
    data: {
      code: `PER${next()}`,
      name: 'Annual 2026',
      year: 2026,
      performanceStart: new Date('2026-01-01'),
      performanceEnd: new Date('2026-12-31'),
      openDate: new Date('2026-12-01'),
      dueDate: new Date('2026-12-15'),
      approvalDueDate: new Date('2026-12-31'),
    },
  });
}

/** Builds an AuthContext for service/API tests from role permission codes. */
export function ctxFor(
  permissions: Iterable<string>,
  extra: Partial<import('@/modules/rbac/policy').AuthContext> = {},
): import('@/modules/rbac/policy').AuthContext {
  return {
    userId: '00000000-0000-7000-8000-000000000001',
    username: 'tester',
    displayName: 'Tester',
    employeeId: null,
    dataScope: 'ALL',
    departmentIds: [],
    permissions: new Set(permissions),
    roleCodes: [],
    mustChangePassword: false,
    ...extra,
  };
}

/** Ensures default roles/permissions exist (idempotent) and returns role ids by code. */
export async function ensureRoles(db: DbClient): Promise<Record<string, string>> {
  const { seedBase } = await import('../../prisma/seed-base');
  await seedBase(db, { adminUsername: 'admin', adminPassword: 'Initial-Admin-123' });
  const roles = await db.role.findMany({ select: { id: true, code: true } });
  return Object.fromEntries(roles.map((r) => [r.code, r.id]));
}

/** A real user row to act as the audited actor, with the given permissions in its context. */
export async function makeActor(db: DbClient, permissions: Iterable<string>) {
  const user = await db.user.create({
    data: { username: `actor.${next()}`, displayName: 'Actor', passwordHash: 'x' },
  });
  return ctxFor(permissions, { userId: user.id, username: user.username });
}

export const uniqueCode = (p = 'X') =>
  `${p}${next()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')}`.slice(0, 25);

/** A RATING bank question (1–5 → 20/50/80/90/100) in its own category. */
export async function makeBankQuestion(
  db: DbClient,
  o: { type?: 'RATING' | 'TEXT' | 'YES_NO'; isActive?: boolean; title?: string } = {},
) {
  const category = await db.questionCategory.create({
    data: { code: uniqueCode('CAT'), name: 'Common Competency', sortOrder: 1 },
  });
  const type = o.type ?? 'RATING';
  return db.question.create({
    data: {
      code: uniqueCode('Q'),
      title: o.title ?? 'ความรับผิดชอบ',
      categoryId: category.id,
      type,
      config: type === 'YES_NO' ? { yesScore: '100', noScore: '0' } : {},
      isRequired: type !== 'TEXT',
      isActive: o.isActive ?? true,
      options:
        type === 'RATING'
          ? {
              create: ['20', '50', '80', '90', '100'].map((score, i) => ({
                sortOrder: i + 1,
                valueLabel: String(i + 1),
                description: `ระดับ ${i + 1}`,
                score,
              })),
            }
          : undefined,
    },
    include: { options: { orderBy: { sortOrder: 'asc' } }, category: true },
  });
}

/** Template with Version 1 PUBLISHED: sections 40/60 with 1 and 2 rating questions from the bank. */
export async function makePublishedTemplate(
  db: DbClient,
  o: { name?: string; requireCommentOnFirst?: boolean } = {},
) {
  const template = await db.evaluationTemplate.create({
    data: { code: uniqueCode('T'), name: o.name ?? 'แบบประเมินพนักงานจัดสินค้า' },
  });
  const version = await db.templateVersion.create({
    data: { templateId: template.id, versionNo: 1, name: template.name },
  });
  const layout = [
    { title: 'Common', weight: 40, weights: [100] },
    { title: 'Functional', weight: 60, weights: [50, 50] },
  ];
  const questions = [];
  for (const [si, s] of layout.entries()) {
    const section = await db.templateSection.create({
      data: { templateVersionId: version.id, sortOrder: si + 1, title: s.title, weight: s.weight },
    });
    for (const [qi, w] of s.weights.entries()) {
      const src = await makeBankQuestion(db);
      questions.push(
        await db.templateQuestion.create({
          data: {
            sectionId: section.id,
            sortOrder: qi + 1,
            sourceQuestionId: src.id,
            sourceQuestionRevision: src.revision,
            code: src.code,
            title: src.title,
            categoryName: src.category.name,
            type: src.type,
            weight: w,
            requireComment: !!o.requireCommentOnFirst && questions.length === 0,
            options: {
              create: src.options.map((op) => ({
                sortOrder: op.sortOrder,
                valueLabel: op.valueLabel,
                description: op.description,
                score: op.score,
              })),
            },
          },
        }),
      );
    }
  }
  const published = await db.templateVersion.update({
    where: { id: version.id },
    data: { status: 'PUBLISHED', publishedAt: new Date() },
  });
  return { template, version: published, questions };
}

/** A bare assignment row (no evaluation) — enough to make a period "used". */
export async function makeAssignmentRow(db: DbClient, periodId: string) {
  const [employee, evaluator, tpl] = [
    await makeEmployee(db),
    await makeUser(db),
    await makePublishedTemplate(db),
  ];
  return db.evaluationAssignment.create({
    data: {
      periodId,
      employeeId: employee.id,
      evaluatorUserId: evaluator.id,
      templateVersionId: tpl.version.id,
      dueDate: new Date('2026-12-15'),
    },
  });
}
