import { afterAll, describe, expect, it } from 'vitest';
import { seedBase } from '../../prisma/seed-base';
import { seedDemo } from '../../prisma/seed-demo';
import { PERMISSIONS, DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { SETTINGS_DEFAULTS } from '@/modules/settings/schemas';
import { testDb } from './helpers';

const db = testDb();
const admin = { adminUsername: 'admin', adminPassword: 'Initial-Admin-123' };

afterAll(async () => {
  await db.$disconnect();
});

describe('seedBase', () => {
  it('is idempotent and does not overwrite edited settings or the admin password', async () => {
    await seedBase(db, admin);
    const firstAdmin = await db.user.findUniqueOrThrow({ where: { username: 'admin' } });
    await db.systemSetting.update({
      where: { key: 'company.name' },
      data: { value: 'บริษัท ทดสอบ จำกัด' },
    });

    await seedBase(db, { ...admin, adminPassword: 'Another-Password-1' });

    expect(await db.permission.count()).toBe(PERMISSIONS.length);
    expect(await db.role.count()).toBe(DEFAULT_ROLES.length);
    expect(await db.systemSetting.count()).toBe(Object.keys(SETTINGS_DEFAULTS).length);
    const setting = await db.systemSetting.findUniqueOrThrow({ where: { key: 'company.name' } });
    expect(setting.value).toBe('บริษัท ทดสอบ จำกัด');
    const adminAfter = await db.user.findUniqueOrThrow({ where: { username: 'admin' } });
    expect(adminAfter.passwordHash).toBe(firstAdmin.passwordHash);
  });

  it('creates the super admin with an argon2id hash who must change password', async () => {
    const user = await db.user.findUniqueOrThrow({
      where: { username: 'admin' },
      include: { roles: { include: { role: true } } },
    });
    expect(user.passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(user.mustChangePassword).toBe(true);
    expect(user.dataScope).toBe('ALL');
    expect(user.roles.map((r) => r.role.code)).toEqual(['SUPER_ADMIN']);
  });

  it('creates grading scale DEFAULT v1 matching the spec', async () => {
    const version = await db.gradingScaleVersion.findFirstOrThrow({
      where: { scale: { code: 'DEFAULT' }, versionNo: 1 },
      include: { items: { orderBy: { sortOrder: 'asc' } } },
    });
    expect(version.items.map((i) => [i.code, i.minScore.toString(), i.minInclusive])).toEqual([
      ['A+', '95', false],
      ['A', '90', true],
      ['B', '80', true],
      ['C', '70', true],
      ['D', '60', true],
      ['E', '50', true],
      ['F', '0', true],
    ]);
    expect(await db.gradingScaleVersion.count()).toBe(1);
  });

  it('refuses to create the first admin without a password', async () => {
    await expect(seedBase(db, { adminUsername: 'second-admin' })).rejects.toThrow(
      /INITIAL_ADMIN_PASSWORD/,
    );
  });

  it('refuses a weak initial admin password', async () => {
    await expect(
      seedBase(db, { adminUsername: 'third-admin', adminPassword: 'short' }),
    ).rejects.toThrow(/at least 10/);
  });
});

describe('seedDemo', () => {
  it('refuses to run in production', async () => {
    await expect(seedDemo(db, { nodeEnv: 'production', allowDemo: true })).rejects.toThrow(
      /production/,
    );
  });

  it('refuses to run without explicit ALLOW_DEMO_SEED even when NODE_ENV is unset', async () => {
    await expect(seedDemo(db, { nodeEnv: undefined, allowDemo: false })).rejects.toThrow(
      /ALLOW_DEMO_SEED/,
    );
  });

  it('creates departments, employees and demo users linked to roles', async () => {
    await seedDemo(db, { nodeEnv: 'development', allowDemo: true });
    await seedDemo(db, { nodeEnv: 'development', allowDemo: true });
    // other test files share this database, so count only demo-coded rows
    expect(await db.department.count({ where: { code: { in: ['WH', 'DL', 'OF', 'MG'] } } })).toBe(
      4,
    );
    expect(await db.employee.count({ where: { employeeCode: { startsWith: 'DEMO-' } } })).toBe(12);
    const sup = await db.user.findUniqueOrThrow({
      where: { username: 'sup.warehouse' },
      include: { roles: { include: { role: true } }, employee: true },
    });
    expect(sup.roles.map((r) => r.role.code)).toEqual(['SUPERVISOR']);
    expect(sup.employee).not.toBeNull();
    const primaries = await db.employeeSupervisor.count({
      where: { supervisorEmployeeId: sup.employeeId!, isPrimary: true },
    });
    expect(primaries).toBeGreaterThan(0);
  });

  it('creates the demo question bank (spec §4.6 picker example)', async () => {
    const { validateQuestionDefinition } = await import('@/modules/scoring');
    const { toScoringQuestion } = await import('@/modules/questions/mapping');
    await seedDemo(db, { nodeEnv: 'development', allowDemo: true });
    const questions = await db.question.findMany({
      where: { code: { startsWith: 'DEMO-Q-' } },
      include: { options: { orderBy: { sortOrder: 'asc' } } },
    });
    expect(questions).toHaveLength(11);
    const rating = questions.filter((q) => q.type === 'RATING');
    expect(rating.length).toBeGreaterThan(0);
    for (const q of rating)
      expect(q.options.map((o) => o.score.toString())).toEqual(['20', '50', '80', '90', '100']);
    for (const q of questions) {
      expect(validateQuestionDefinition(toScoringQuestion({ ...q, options: q.options }))).toEqual(
        [],
      );
    }
  });

  it('creates the published demo picker template (Requirements §4.6) once', async () => {
    const { getVersion } = await import('@/modules/templates/versions');
    const { publishIssues } = await import('@/modules/templates/issues');
    await seedDemo(db, { nodeEnv: 'development', allowDemo: true });
    await seedDemo(db, { nodeEnv: 'development', allowDemo: true });
    const t = await db.evaluationTemplate.findUniqueOrThrow({
      where: { code: 'DEMO-PICKER' },
      include: { versions: true, departments: { include: { department: true } } },
    });
    expect(t.departments.map((d) => d.department.code)).toEqual(['WH']);
    expect(t.versions.map((v) => [v.versionNo, v.status])).toEqual([[1, 'PUBLISHED']]);
    const v = await getVersion(db, t.versions[0]!.id);
    expect(v.sections.map((s) => s.weight)).toEqual(['30', '70', '0']);
    expect(v.sections.flatMap((s) => s.questions)).toHaveLength(11);
    expect(publishIssues(v)).toEqual([]);
  });

  it('creates the demo period DEMO-2026 with WH participants auto-assigned to sup.warehouse, once', async () => {
    await seedDemo(db, { nodeEnv: 'development', allowDemo: true });
    await seedDemo(db, { nodeEnv: 'development', allowDemo: true });
    const period = await db.evaluationPeriod.findUniqueOrThrow({
      where: { code: 'DEMO-2026' },
      include: { participants: { include: { employee: { include: { department: true } } } } },
    });
    expect(period.status).toBe('DRAFT');
    const wh = await db.employee.findMany({
      where: { department: { code: 'WH' }, status: 'ACTIVE' },
    });
    expect(period.participants.map((p) => p.employeeId).sort()).toEqual(wh.map((e) => e.id).sort());
    const sup = await db.user.findUniqueOrThrow({ where: { username: 'sup.warehouse' } });
    const underSup = await db.employeeSupervisor.findMany({
      where: {
        supervisorEmployeeId: sup.employeeId!,
        isPrimary: true,
        effectiveTo: null,
        employee: { department: { code: 'WH' } },
      },
    });
    const assignments = await db.evaluationAssignment.findMany({
      where: { periodId: period.id, isCancelled: false },
      include: { templateVersion: { include: { template: true } } },
    });
    expect(assignments.map((a) => a.employeeId).sort()).toEqual(
      underSup.map((l) => l.employeeId).sort(),
    );
    for (const a of assignments) {
      expect(a.evaluatorUserId).toBe(sup.id);
      expect([a.templateVersion.template.code, a.templateVersion.versionNo]).toEqual([
        'DEMO-PICKER',
        1,
      ]);
    }
  });
});
