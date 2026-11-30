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
