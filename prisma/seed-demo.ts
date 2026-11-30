/**
 * Demo data for development and testing ONLY. Refuses to run when NODE_ENV=production and
 * unless ALLOW_DEMO_SEED=1 is set explicitly (demo users have a well-known password).
 * Demo login password for every demo user: Demo@12345 (requires base seed first).
 * Usage: ALLOW_DEMO_SEED=1 pnpm db:seed:demo
 */
import 'dotenv/config';
import { isMainModule } from '../scripts/is-main';
import { hashPassword } from '@/modules/auth/password';
import { createPrismaClient, type DbClient } from '@/lib/prisma-client';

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
