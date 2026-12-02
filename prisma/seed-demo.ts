/**
 * Demo data for development and testing ONLY. Refuses to run when NODE_ENV=production and
 * unless ALLOW_DEMO_SEED=1 is set explicitly (demo users have a well-known password).
 * Demo login password for every demo user: Demo@12345 (requires base seed first).
 * Usage: ALLOW_DEMO_SEED=1 pnpm db:seed:demo
 */
import 'dotenv/config';
import { isMainModule } from '../scripts/is-main';
import { hashPassword } from '@/modules/auth/password';
import { SETTINGS_DEFAULTS } from '@/modules/settings/schemas';
import { createPrismaClient, type DbClient } from '@/lib/prisma-client';
import type { AuthContext } from '@/modules/rbac/policy';
import { autoAssign } from '@/modules/assignments/service';
import { createPeriod } from '@/modules/periods/periods';
import { addParticipants, replaceRules } from '@/modules/periods/setup';
import { publishVersion } from '@/modules/templates/publish';
import { createTemplate } from '@/modules/templates/templates';
import { saveDraftContent } from '@/modules/templates/versions';

const DEPARTMENTS = [
  {
    code: 'WH',
    name: 'Warehouse',
    positions: [
      ['WH-PICK', 'Picker'],
      ['WH-CHK', 'Checker'],
      ['WH-RCV', 'Receiving Officer'],
      ['WH-SUP', 'Warehouse Supervisor'],
    ],
  },
  {
    code: 'DL',
    name: 'Delivery',
    positions: [
      ['DL-DRV', 'Driver'],
      ['DL-AST', 'Delivery Assistant'],
    ],
  },
  {
    code: 'OF',
    name: 'Office',
    positions: [
      ['OF-SALES', 'Sales Officer'],
      ['OF-PUR', 'Purchasing Officer'],
      ['OF-ACC', 'Accounting Officer'],
      ['OF-ADM', 'Administrative Officer'],
    ],
  },
  { code: 'MG', name: 'Management', positions: [['MG-MGR', 'Manager']] },
] as const;

const CATEGORIES = [
  'Common Competency',
  'Functional Competency',
  'Work Quality',
  'Productivity',
  'Responsibility',
  'Discipline',
  'Teamwork',
  'Communication',
  'Leadership',
  'Safety',
  'Problem Solving',
];

// [code, first, last, nickname, positionCode, supervisorCode]
const EMPLOYEES = [
  ['DEMO-001', 'วิชัย', 'ผู้จัดการ', 'ชัย', 'MG-MGR', null],
  ['DEMO-002', 'สมศักดิ์', 'คุมคลัง', 'ศักดิ์', 'WH-SUP', 'DEMO-001'],
  ['DEMO-003', 'สมชาย', 'ใจดี', 'ชาย', 'WH-PICK', 'DEMO-002'],
  ['DEMO-004', 'สมหญิง', 'รักงาน', 'หญิง', 'WH-PICK', 'DEMO-002'],
  ['DEMO-005', 'มานะ', 'ตรวจดี', 'นะ', 'WH-CHK', 'DEMO-002'],
  ['DEMO-006', 'ปิติ', 'รับของ', 'ติ', 'WH-RCV', 'DEMO-002'],
  ['DEMO-007', 'ชูใจ', 'ขับดี', 'ใจ', 'DL-DRV', 'DEMO-001'],
  ['DEMO-008', 'วีระ', 'ช่วยส่ง', 'ระ', 'DL-AST', 'DEMO-007'],
  ['DEMO-009', 'สุดา', 'ขายเก่ง', 'ดา', 'OF-SALES', 'DEMO-001'],
  ['DEMO-010', 'อรุณ', 'จัดซื้อ', 'รุณ', 'OF-PUR', 'DEMO-001'],
  ['DEMO-011', 'กานดา', 'บัญชี', 'ดา', 'OF-ACC', 'DEMO-001'],
  ['DEMO-012', 'นภา', 'ธุรการ', 'ภา', 'OF-ADM', 'DEMO-001'],
] as const;

const DEMO_QUESTIONS: {
  code: string;
  title: string;
  type: 'RATING' | 'YES_NO' | 'TEXT';
  functional?: boolean;
  allowNa?: boolean;
}[] = [
  { code: 'DEMO-Q-RESP', title: 'ความรับผิดชอบ', type: 'RATING' },
  { code: 'DEMO-Q-TEAM', title: 'การทำงานร่วมกับผู้อื่น', type: 'RATING' },
  { code: 'DEMO-Q-RULE', title: 'การปฏิบัติตามกฎระเบียบ', type: 'RATING' },
  { code: 'DEMO-Q-COMM', title: 'การสื่อสาร', type: 'RATING' },
  { code: 'DEMO-Q-PICK-ACC', title: 'ความถูกต้องในการจัดสินค้า', type: 'RATING', functional: true },
  { code: 'DEMO-Q-PICK-SPD', title: 'ความรวดเร็วในการทำงาน', type: 'RATING', functional: true },
  { code: 'DEMO-Q-WMS', title: 'การใช้งาน WMS ได้ถูกต้อง', type: 'YES_NO', functional: true },
  { code: 'DEMO-Q-FEFO', title: 'การปฏิบัติตาม FEFO', type: 'RATING', functional: true },
  {
    code: 'DEMO-Q-LOT',
    title: 'การตรวจสอบ Lot และ Expiry Date',
    type: 'RATING',
    functional: true,
    allowNa: true,
  },
  { code: 'DEMO-Q-AREA', title: 'การดูแลพื้นที่ทำงาน', type: 'RATING', functional: true },
  { code: 'DEMO-Q-NOTE', title: 'ข้อเสนอแนะเพิ่มเติม', type: 'TEXT' },
];

const DEMO_USERS = [
  {
    username: 'hr.demo',
    displayName: 'HR Demo',
    role: 'HR_ADMIN',
    dataScope: 'ALL',
    employee: null,
  },
  {
    username: 'sup.warehouse',
    displayName: 'สมศักดิ์ คุมคลัง',
    role: 'SUPERVISOR',
    dataScope: 'ASSIGNED',
    employee: 'DEMO-002',
  },
  {
    username: 'approver.demo',
    displayName: 'วิชัย ผู้จัดการ',
    role: 'APPROVER',
    dataScope: 'ALL',
    employee: 'DEMO-001',
  },
] as const;

export async function seedDemo(
  db: DbClient,
  opts: { nodeEnv: string | undefined; allowDemo: boolean },
): Promise<void> {
  if (opts.nodeEnv === 'production') throw new Error('Demo seed must never run in production');
  if (!opts.allowDemo)
    throw new Error('Set ALLOW_DEMO_SEED=1 to load demo data (development only)');

  const positionIds = new Map<string, { id: string; departmentId: string }>();
  for (const [i, d] of DEPARTMENTS.entries()) {
    const dept = await db.department.upsert({
      where: { code: d.code },
      create: { code: d.code, name: d.name, sortOrder: i + 1 },
      update: {},
    });
    for (const [j, [code, name]] of d.positions.entries()) {
      const pos = await db.position.upsert({
        where: { code },
        create: { code, name, departmentId: dept.id, sortOrder: j + 1 },
        update: {},
      });
      positionIds.set(code, { id: pos.id, departmentId: dept.id });
    }
  }

  for (const [i, name] of CATEGORIES.entries()) {
    const code = name.toUpperCase().replace(/\s+/g, '_');
    await db.questionCategory.upsert({
      where: { code },
      create: { code, name, sortOrder: i + 1 },
      update: {},
    });
  }

  const employeeIds = new Map<string, string>();
  for (const [code, firstName, lastName, nickname, positionCode] of EMPLOYEES) {
    const pos = positionIds.get(positionCode)!;
    const e = await db.employee.upsert({
      where: { employeeCode: code },
      create: {
        employeeCode: code,
        firstName,
        lastName,
        nickname,
        departmentId: pos.departmentId,
        positionId: pos.id,
        startDate: new Date('2023-01-01'),
      },
      update: {},
    });
    employeeIds.set(code, e.id);
  }
  for (const [code, , , , , supervisorCode] of EMPLOYEES) {
    if (!supervisorCode) continue;
    const employeeId = employeeIds.get(code)!;
    const exists = await db.employeeSupervisor.findFirst({
      where: { employeeId, isPrimary: true, effectiveTo: null },
    });
    if (!exists) {
      await db.employeeSupervisor.create({
        data: {
          employeeId,
          supervisorEmployeeId: employeeIds.get(supervisorCode)!,
          isPrimary: true,
        },
      });
    }
  }

  // Demo question bank — Requirements §4.6 "แบบประเมินพนักงานจัดสินค้า"
  const scale = SETTINGS_DEFAULTS['scoring.defaultRatingScale'];
  const category = async (code: string) =>
    (await db.questionCategory.findUniqueOrThrow({ where: { code } })).id;
  const common = await category('COMMON_COMPETENCY');
  const functional = await category('FUNCTIONAL_COMPETENCY');
  const wh = await db.department.findUniqueOrThrow({ where: { code: 'WH' } });
  for (const q of DEMO_QUESTIONS) {
    if (await db.question.findUnique({ where: { code: q.code } })) continue;
    await db.question.create({
      data: {
        code: q.code,
        title: q.title,
        categoryId: q.functional ? functional : common,
        type: q.type,
        config: q.type === 'YES_NO' ? { yesScore: '100', noScore: '0' } : {},
        isRequired: q.type !== 'TEXT',
        allowNa: q.allowNa ?? false,
        options:
          q.type === 'RATING'
            ? {
                create: scale.map((l, i) => ({
                  sortOrder: i + 1,
                  valueLabel: String(l.level),
                  description: l.description,
                  score: l.score,
                })),
              }
            : undefined,
        departments: q.functional ? { create: [{ departmentId: wh.id }] } : undefined,
      },
    });
  }

  const passwordHash = await hashPassword('Demo@12345');
  for (const u of DEMO_USERS) {
    if (await db.user.findUnique({ where: { username: u.username } })) continue;
    const role = await db.role.findUniqueOrThrow({ where: { code: u.role } });
    await db.user.create({
      data: {
        username: u.username,
        displayName: u.displayName,
        passwordHash,
        dataScope: u.dataScope,
        employeeId: u.employee ? employeeIds.get(u.employee) : null,
        roles: { create: [{ roleId: role.id }] },
      },
    });
  }
  const approver = await db.user.findUniqueOrThrow({ where: { username: 'approver.demo' } });
  await db.department.updateMany({
    where: { defaultApproverUserId: null, code: { in: DEPARTMENTS.map((d) => d.code) } },
    data: { defaultApproverUserId: approver.id },
  });

  await seedDemoTemplate(db);
  await seedDemoPeriod(db);
}

async function hrActor(db: DbClient): Promise<AuthContext> {
  const hr = await db.user.findUniqueOrThrow({ where: { username: 'hr.demo' } });
  return {
    userId: hr.id,
    username: hr.username,
    displayName: hr.displayName,
    employeeId: null,
    dataScope: 'ALL',
    departmentIds: [],
    permissions: new Set([
      'template.view',
      'template.create',
      'template.edit',
      'template.publish',
      'period.view',
      'period.create',
      'period.edit',
      'assignment.create',
    ]),
    roleCodes: ['HR_ADMIN'],
    mustChangePassword: false,
  };
}

/** "Annual Evaluation 2026" (DRAFT): WH participants auto-assigned from their primary supervisor. */
async function seedDemoPeriod(db: DbClient) {
  if (await db.evaluationPeriod.findUnique({ where: { code: 'DEMO-2026' } })) return;
  const actor = await hrActor(db);
  const wh = await db.department.findUniqueOrThrow({ where: { code: 'WH' } });
  const template = await db.evaluationTemplate.findUniqueOrThrow({
    where: { code: 'DEMO-PICKER' },
    include: {
      versions: { where: { status: 'PUBLISHED' }, orderBy: { versionNo: 'desc' }, take: 1 },
    },
  });
  const { id } = await createPeriod(db, actor, {
    code: 'DEMO-2026',
    name: 'Annual Evaluation 2026',
    year: 2026,
    performanceStart: '2026-01-01',
    performanceEnd: '2026-12-31',
    openDate: '2026-12-01',
    dueDate: '2026-12-15',
    approvalDueDate: '2026-12-31',
    description: 'รอบตัวอย่างสำหรับทดลองใช้งาน',
  });
  await replaceRules(db, actor, id, {
    version: 1,
    rules: [{ departmentId: wh.id, templateVersionId: template.versions[0]!.id }],
  });
  await addParticipants(db, actor, id, { departmentIds: [wh.id] });
  await autoAssign(db, actor, id, {});
}

/** Requirements §4.6 "แบบประเมินพนักงานจัดสินค้า" — Version 1 published through the real services. */
async function seedDemoTemplate(db: DbClient) {
  if (await db.evaluationTemplate.findUnique({ where: { code: 'DEMO-PICKER' } })) return;
  const actor = await hrActor(db);

  const wh = await db.department.findUniqueOrThrow({ where: { code: 'WH' } });
  const ids = new Map(
    (
      await db.question.findMany({
        where: { code: { startsWith: 'DEMO-Q-' } },
        select: { id: true, code: true },
      })
    ).map((q) => [q.code, q.id]),
  );
  const q = (
    code: string,
    weight: string,
    o: { allowNa?: boolean; isRequired?: boolean } = {},
  ) => ({
    sourceQuestionId: ids.get(code)!,
    weight,
    isRequired: o.isRequired ?? true,
    unansweredPolicy: 'EXCLUDE',
    allowNa: o.allowNa ?? false,
    requireNaReason: false,
    requireComment: false,
  });
  const name = 'แบบประเมินพนักงานจัดสินค้า';
  const { versionId } = await createTemplate(db, actor, {
    code: 'DEMO-PICKER',
    name,
    description: 'ตัวอย่างตาม Requirements §4.6',
    departmentIds: [wh.id],
    positionIds: [],
  });
  const v = await saveDraftContent(db, actor, versionId, {
    version: 1,
    name,
    description: 'ตัวอย่างตาม Requirements §4.6',
    evaluatorInstructions: 'ประเมินจากพฤติกรรมและผลงานจริงตลอดช่วงการประเมิน',
    sections: [
      {
        title: 'Common Competency',
        weight: '30',
        questions: ['DEMO-Q-RESP', 'DEMO-Q-TEAM', 'DEMO-Q-RULE', 'DEMO-Q-COMM'].map((c) =>
          q(c, '25'),
        ),
      },
      {
        title: 'Functional Competency',
        weight: '70',
        questions: [
          q('DEMO-Q-PICK-ACC', '20'),
          q('DEMO-Q-PICK-SPD', '20'),
          q('DEMO-Q-WMS', '15'),
          q('DEMO-Q-FEFO', '15'),
          q('DEMO-Q-LOT', '15', { allowNa: true }),
          q('DEMO-Q-AREA', '15'),
        ],
      },
      {
        title: 'ข้อเสนอแนะ',
        weight: '0',
        questions: [q('DEMO-Q-NOTE', '0', { isRequired: false })],
      },
    ],
  });
  await publishVersion(db, actor, versionId, { version: v.version });
}

if (isMainModule(import.meta.url, process.argv[1])) {
  const db = createPrismaClient();
  seedDemo(db, { nodeEnv: process.env.NODE_ENV, allowDemo: process.env.ALLOW_DEMO_SEED === '1' })
    .then(() => console.log('Demo seed complete'))
    .catch((e: unknown) => {
      console.error(e instanceof Error ? e.message : e);
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
}
