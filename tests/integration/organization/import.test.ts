import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDepartment } from '@/modules/organization/departments';
import { readWorkbook } from '@/modules/organization/import/read';
import { buildTemplate } from '@/modules/organization/import/template';
import {
  confirmImport,
  createImportPreview,
  getImportPreview,
} from '@/modules/organization/import/service';
import { createPosition } from '@/modules/organization/positions';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { ensureRoles, makeActor, next, testDb } from '../helpers';

const db = testDb();
let hr: AuthContext;
let other: AuthContext;
let dept: string;
let pos: string;
const tag = () =>
  next()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

beforeAll(async () => {
  await ensureRoles(db);
  const perms = DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions;
  hr = await makeActor(db, perms);
  other = await makeActor(db, perms);
  dept = `IM${tag()}`.slice(0, 20);
  pos = `IP${tag()}`.slice(0, 20);
  const d = await createDepartment(db, hr, { code: dept, name: 'Import Dept' });
  await createPosition(db, hr, { code: pos, name: 'Import Pos', departmentId: d.id });
});
afterAll(async () => {
  await db.$disconnect();
});

type Cell = string | number | Date | null;
async function workbook(rows: Cell[][], headers?: string[]): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Employees');
  ws.addRow(
    headers ?? [
      'employee_code*',
      'first_name*',
      'Last Name*',
      'nickname',
      'department_code*',
      'position_code*',
      'start_date*',
      'end_date',
      'status',
      'primary_supervisor_code',
      'remarks',
    ],
  );
  for (const r of rows) ws.addRow(r);
  return new Uint8Array(await wb.xlsx.writeBuffer());
}
const person = (code: string, sup: string | null = null, start: Cell = '2024-01-15'): Cell[] => [
  code,
  'ทดสอบ',
  'นำเข้า',
  null,
  dept,
  pos,
  start,
  null,
  'ACTIVE',
  sup,
  null,
];

describe('readWorkbook', () => {
  it('maps headers loosely, reads date cells and numeric codes, skips blank rows', async () => {
    const bytes = await workbook([
      [
        1001,
        'ก',
        'ข',
        null,
        dept.toLowerCase(),
        pos,
        new Date(Date.UTC(2024, 0, 15)),
        null,
        null,
        null,
        null,
      ],
      [],
      ['E-2', 'ค', 'ง', null, dept, pos, '15/01/2567', null, null, null, null],
    ]);
    const rows = await readWorkbook(bytes);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      rowNumber: 2,
      cells: { employee_code: '1001', last_name: 'ข', start_date: '2024-01-15' },
    });
    expect(rows[1]!.rowNumber).toBe(4);
  });

  it('rejects a file without the required columns', async () => {
    await expect(readWorkbook(await workbook([], ['name', 'dept']))).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });

  it('rejects something that is not an xlsx file', async () => {
    await expect(readWorkbook(new TextEncoder().encode('a,b,c'))).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });

  it('rejects a workbook whose decompressed content exceeds the limit', async () => {
    const rows = Array.from({ length: 300 }, (_, i) => person(`L${i}`));
    await expect(
      readWorkbook(await workbook(rows), { maxInflatedBytes: 20_000 }),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });

  it('caps very long cells so they become row errors instead of huge payloads', async () => {
    const rows = await readWorkbook(
      await workbook([
        [
          `E-${'9'.repeat(5)}`,
          'ก'.repeat(30_000),
          'ข',
          null,
          dept,
          pos,
          '2024-01-01',
          null,
          null,
          null,
          null,
        ],
      ]),
    );
    expect(rows[0]!.cells.first_name!.length).toBeLessThanOrEqual(1001);
  });

  it('rejects more than 1000 data rows', async () => {
    const rows = Array.from({ length: 1001 }, (_, i) => person(`R${i}`));
    await expect(readWorkbook(await workbook(rows))).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('the generated template is readable and lists the required columns', async () => {
    const bytes = await buildTemplate(db);
    expect(await readWorkbook(bytes)).toEqual([]);
  });
});

describe('import preview and confirm', () => {
  it('creates employees and supervisors from a clean file', async () => {
    const t = tag();
    const boss = `B${t}`.slice(0, 20);
    const emp = `E${t}`.slice(0, 20);
    const bytes = await workbook([person(emp, boss), person(boss)]);
    const { batchId } = await createImportPreview(db, hr, { name: 'emp.xlsx', bytes });
    const preview = await getImportPreview(db, hr, batchId);
    expect(preview.summary).toMatchObject({ total: 2, create: 2, update: 0, errorRows: 0 });

    expect(await confirmImport(db, hr, batchId)).toEqual({ created: 2, updated: 0 });
    const e = await db.employee.findUniqueOrThrow({
      where: { employeeCode: emp },
      include: { supervisors: { where: { effectiveTo: null }, include: { supervisor: true } } },
    });
    expect(e.supervisors[0]!.supervisor.employeeCode).toBe(boss);
    expect(
      await db.auditLog.count({ where: { recordId: batchId, action: 'EMPLOYEE_IMPORT' } }),
    ).toBe(1);
    await expect(confirmImport(db, hr, batchId)).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('updates existing employees and allows swapping supervisors in one file', async () => {
    const t = tag();
    const [a, b, c] = ['A', 'B', 'C'].map((p) => `${p}${t}`.slice(0, 20)) as [
      string,
      string,
      string,
    ];
    // today: B supervises A
    const first = await createImportPreview(db, hr, {
      name: 'x.xlsx',
      bytes: await workbook([person(b), person(c), person(a, b)]),
    });
    await confirmImport(db, hr, first.batchId);
    // file: A now reports to C, and B reports to A (valid final graph)
    const second = await createImportPreview(db, hr, {
      name: 'y.xlsx',
      bytes: await workbook([person(b, a), person(a, c)]),
    });
    expect((await getImportPreview(db, hr, second.batchId)).summary).toMatchObject({
      update: 2,
      errorRows: 0,
    });
    expect(await confirmImport(db, hr, second.batchId)).toEqual({ created: 0, updated: 2 });
    const bRow = await db.employee.findUniqueOrThrow({
      where: { employeeCode: b },
      include: { supervisors: { where: { effectiveTo: null }, include: { supervisor: true } } },
    });
    expect(bRow.supervisors[0]!.supervisor.employeeCode).toBe(a);
  });

  it('refuses to confirm a file with errors and creates nothing', async () => {
    const code = `X${tag()}`.slice(0, 20);
    const { batchId } = await createImportPreview(db, hr, {
      name: 'bad.xlsx',
      bytes: await workbook([person(code), person(`Y${tag()}`.slice(0, 20), null, '31/02/2024')]),
    });
    expect((await getImportPreview(db, hr, batchId)).summary.errorRows).toBe(1);
    await expect(confirmImport(db, hr, batchId)).rejects.toMatchObject({ code: 'VALIDATION' });
    expect(await db.employee.count({ where: { employeeCode: code } })).toBe(0);
  });

  it('another user cannot see or confirm the batch', async () => {
    const { batchId } = await createImportPreview(db, hr, {
      name: 'a.xlsx',
      bytes: await workbook([person(`Z${tag()}`.slice(0, 20))]),
    });
    await expect(getImportPreview(db, other, batchId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(confirmImport(db, other, batchId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('an expired batch cannot be confirmed', async () => {
    const { batchId } = await createImportPreview(db, hr, {
      name: 'a.xlsx',
      bytes: await workbook([person(`Q${tag()}`.slice(0, 20))]),
    });
    await db.importBatch.update({
      where: { id: batchId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await expect(confirmImport(db, hr, batchId)).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('re-validates at confirm time against current data', async () => {
    const d = await createDepartment(db, hr, {
      code: `TMP${tag()}`.slice(0, 20),
      name: 'Soon closed',
    });
    const p = await createPosition(db, hr, {
      code: `TP${tag()}`.slice(0, 20),
      name: 'Tmp',
      departmentId: d.id,
    });
    const dc = (await db.department.findUniqueOrThrow({ where: { id: d.id } })).code;
    const pc = (await db.position.findUniqueOrThrow({ where: { id: p.id } })).code;
    const { batchId } = await createImportPreview(db, hr, {
      name: 'a.xlsx',
      bytes: await workbook([
        [`W${tag()}`.slice(0, 20), 'ก', 'ข', null, dc, pc, '2024-01-01', null, null, null, null],
      ]),
    });
    await db.department.update({ where: { id: d.id }, data: { isActive: false } });
    await expect(confirmImport(db, hr, batchId)).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('rejects non-xlsx names and oversized files', async () => {
    await expect(
      createImportPreview(db, hr, { name: 'a.csv', bytes: new Uint8Array(10) }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(
      createImportPreview(db, hr, { name: 'a.xlsx', bytes: new Uint8Array(2 * 1024 * 1024 + 1) }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('re-importing a resigned employee with blank optional cells keeps status and end date', async () => {
    const code = `R${tag()}`.slice(0, 20);
    const first = await createImportPreview(db, hr, {
      name: 'a.xlsx',
      bytes: await workbook([
        [code, 'ก', 'ข', 'เล่น', dept, pos, '2024-01-01', '2024-06-30', 'RESIGNED', null, 'note'],
      ]),
    });
    await confirmImport(db, hr, first.batchId);
    const second = await createImportPreview(db, hr, {
      name: 'b.xlsx',
      bytes: await workbook([
        [code, 'ก', 'ใหม่', null, dept, pos, '2024-01-01', null, null, null, null],
      ]),
    });
    await confirmImport(db, hr, second.batchId);
    const e = await db.employee.findUniqueOrThrow({ where: { employeeCode: code } });
    expect(e).toMatchObject({
      lastName: 'ใหม่',
      status: 'RESIGNED',
      nickname: 'เล่น',
      remarks: 'note',
    });
    expect(e.endDate?.toISOString().slice(0, 10)).toBe('2024-06-30');
  });

  it('a row previewed as new fails if the code was created meanwhile (no silent overwrite)', async () => {
    const code = `C${tag()}`.slice(0, 20);
    const { batchId } = await createImportPreview(db, hr, {
      name: 'a.xlsx',
      bytes: await workbook([person(code)]),
    });
    const deptRow = await db.department.findUniqueOrThrow({ where: { code: dept } });
    const posRow = await db.position.findUniqueOrThrow({ where: { code: pos } });
    await db.employee.create({
      data: {
        employeeCode: code,
        firstName: 'อื่น',
        lastName: 'คน',
        departmentId: deptRow.id,
        positionId: posRow.id,
        startDate: new Date('2023-01-01'),
      },
    });
    await expect(confirmImport(db, hr, batchId)).rejects.toMatchObject({ code: 'VALIDATION' });
    expect((await db.employee.findUniqueOrThrow({ where: { employeeCode: code } })).firstName).toBe(
      'อื่น',
    );
    // the failure is saved on the batch so the preview shows what to fix
    expect((await getImportPreview(db, hr, batchId)).summary.errorRows).toBe(1);
  });

  it('a department-scoped importer gets row errors for other departments', async () => {
    const d = await db.department.findUniqueOrThrow({ where: { code: dept } });
    const otherDept = await createDepartment(db, hr, {
      code: `OD${tag()}`.slice(0, 20),
      name: 'Other',
    });
    const scoped = { ...hr, dataScope: 'DEPARTMENTS' as const, departmentIds: [otherDept.id] };
    const { batchId } = await createImportPreview(db, scoped, {
      name: 'a.xlsx',
      bytes: await workbook([person(`S${tag()}`.slice(0, 20))]),
    });
    const preview = await getImportPreview(db, scoped, batchId);
    expect(preview.summary.errorRows).toBe(1);
    expect(preview.rows[0]!.errors.join()).toMatch(/ขอบเขต/);
    void d;
  });

  it('the import audit keeps the previous supervisor', async () => {
    const t = tag();
    const [a, b, c] = ['A', 'B', 'C'].map((p) => `${p}${t}`.slice(0, 20)) as [
      string,
      string,
      string,
    ];
    const first = await createImportPreview(db, hr, {
      name: 'x.xlsx',
      bytes: await workbook([person(b), person(c), person(a, b)]),
    });
    await confirmImport(db, hr, first.batchId);
    const second = await createImportPreview(db, hr, {
      name: 'y.xlsx',
      bytes: await workbook([person(a, c)]),
    });
    await confirmImport(db, hr, second.batchId);
    const [aRow, bRow] = await Promise.all([
      db.employee.findUniqueOrThrow({ where: { employeeCode: a } }),
      db.employee.findUniqueOrThrow({ where: { employeeCode: b } }),
    ]);
    const log = await db.auditLog.findFirstOrThrow({
      where: { recordId: aRow.id, action: 'SUPERVISOR_ASSIGN' },
      orderBy: { id: 'desc' },
    });
    expect(log.previousValue).toEqual({ primarySupervisorId: bRow.id });
  });
});
