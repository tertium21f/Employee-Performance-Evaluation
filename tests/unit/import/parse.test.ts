import { describe, expect, it } from 'vitest';
import {
  cellText,
  parseEmployeeRows,
  type ImportLookups,
  type RawRow,
} from '@/modules/organization/import/parse';

const D_WH = '00000000-0000-7000-8000-0000000000d1';
const D_DL = '00000000-0000-7000-8000-0000000000d2';
const P_PICK = '00000000-0000-7000-8000-0000000000p1'.replace('p', 'a');
const P_DRV = '00000000-0000-7000-8000-0000000000b2';
const P_ALL = '00000000-0000-7000-8000-0000000000c3';

function lookups(over: Partial<ImportLookups> = {}): ImportLookups {
  return {
    departments: new Map([
      ['WH', { id: D_WH, active: true }],
      ['DL', { id: D_DL, active: true }],
      ['OLD', { id: '00000000-0000-7000-8000-0000000000d9', active: false }],
    ]),
    positions: new Map([
      ['WH-PICK', { id: P_PICK, departmentId: D_WH, active: true }],
      ['DL-DRV', { id: P_DRV, departmentId: D_DL, active: true }],
      ['CLERK', { id: P_ALL, departmentId: null, active: true }],
    ]),
    employees: new Map([
      ['BOSS', { id: 'e-boss', departmentId: D_WH, inScope: true, active: true }],
      ['EXIST', { id: 'e-exist', departmentId: D_WH, inScope: true, active: true }],
      ['HIDDEN', { id: 'e-hidden', departmentId: D_DL, inScope: false, active: true }],
      ['GONE', { id: 'e-gone', departmentId: D_WH, inScope: true, active: false }],
    ]),
    allowedDepartmentIds: 'ALL',
    supervisorOf: new Map(),
    ...over,
  };
}

let n = 2;
function row(cells: Record<string, string>): RawRow {
  return {
    rowNumber: n++,
    cells: {
      employee_code: 'E-1',
      first_name: 'สมชาย',
      last_name: 'ใจดี',
      department_code: 'WH',
      position_code: 'WH-PICK',
      start_date: '2024-01-15',
      ...cells,
    },
  };
}
const errorsOf = (rows: RawRow[], l = lookups()) => parseEmployeeRows(rows, l).map((r) => r.errors);

describe('cellText', () => {
  it('reads numbers without a trailing .0 and trims strings', () => {
    expect(cellText(1001)).toBe('1001');
    expect(cellText('  E-1 ')).toBe('E-1');
    expect(cellText(null)).toBe('');
    expect(cellText({ richText: [{ text: 'สม' }, { text: 'ชาย' }] })).toBe('สมชาย');
    expect(cellText({ formula: 'A1', result: 'X' })).toBe('X');
    expect(cellText({ text: 'link', hyperlink: 'http://x' })).toBe('link');
  });
});

describe('parseEmployeeRows', () => {
  it('a valid new row is CREATE with resolved ids', () => {
    const [r] = parseEmployeeRows([row({})], lookups());
    expect(r).toMatchObject({ action: 'CREATE', errors: [] });
    expect(r!.data).toMatchObject({
      employeeCode: 'E-1',
      departmentId: D_WH,
      positionId: P_PICK,
      startDate: '2024-01-15',
      status: 'ACTIVE',
    });
  });

  it('an existing code is UPDATE', () => {
    expect(parseEmployeeRows([row({ employee_code: 'EXIST' })], lookups())[0]!.action).toBe(
      'UPDATE',
    );
  });

  it('trims values and accepts lower-case department/position codes', () => {
    const [r] = parseEmployeeRows(
      [row({ employee_code: '  E-9 ', department_code: ' wh ', position_code: 'wh-pick' })],
      lookups(),
    );
    expect(r!.errors).toEqual([]);
    expect(r!.data!.employeeCode).toBe('E-9');
  });

  it('duplicate codes in the file mark every duplicate row', () => {
    const errs = errorsOf([
      row({ employee_code: 'DUP' }),
      row({ employee_code: 'X' }),
      row({ employee_code: 'DUP' }),
    ]);
    expect(errs[0]!.join()).toMatch(/ซ้ำ/);
    expect(errs[1]).toEqual([]);
    expect(errs[2]!.join()).toMatch(/ซ้ำ/);
  });

  it.each([
    ['2567-01-15', '2024-01-15'],
    ['15/01/2567', '2024-01-15'],
    ['15/1/2024', '2024-01-15'],
  ])('start date %j is read as %s', (input, expected) => {
    expect(parseEmployeeRows([row({ start_date: input })], lookups())[0]!.data!.startDate).toBe(
      expected,
    );
  });

  it('an impossible date is a row error, not a rolled-over date', () => {
    expect(errorsOf([row({ start_date: '31/02/2024' })])[0]!.join()).toMatch(/วันเริ่มงาน/);
  });

  it('reports missing required fields by column', () => {
    const errs = errorsOf([row({ first_name: '', start_date: '' })])[0]!.join();
    expect(errs).toMatch(/ชื่อ/);
    expect(errs).toMatch(/วันเริ่มงาน/);
  });

  it('rejects unknown/inactive departments and mismatched positions', () => {
    expect(errorsOf([row({ department_code: 'NOPE' })])[0]!.join()).toMatch(/แผนก/);
    expect(errorsOf([row({ department_code: 'OLD' })])[0]!.join()).toMatch(/แผนก/);
    expect(errorsOf([row({ position_code: 'DL-DRV' })])[0]!.join()).toMatch(/ตำแหน่ง/);
    expect(errorsOf([row({ position_code: 'CLERK' })])[0]).toEqual([]);
  });

  it('rejects departments outside the user scope and existing employees outside scope', () => {
    const scoped = lookups({ allowedDepartmentIds: new Set([D_WH]) });
    expect(
      errorsOf([row({ department_code: 'DL', position_code: 'DL-DRV' })], scoped)[0]!.join(),
    ).toMatch(/ขอบเขต/);
    expect(errorsOf([row({ employee_code: 'HIDDEN' })], scoped)[0]!.join()).toMatch(/ขอบเขต/);
  });

  it('validates status and end date', () => {
    expect(errorsOf([row({ status: 'FIRED' })])[0]!.join()).toMatch(/สถานะ/);
    expect(errorsOf([row({ status: 'resigned' })])[0]!.join()).toMatch(/วันสิ้นสุด/);
    expect(errorsOf([row({ status: 'RESIGNED', end_date: '2024-06-30' })])[0]).toEqual([]);
    expect(errorsOf([row({ end_date: '2023-01-01' })])[0]!.join()).toMatch(/วันสิ้นสุด/);
  });

  it('supervisors may come from the database or from another row in the file', () => {
    expect(errorsOf([row({ primary_supervisor_code: 'BOSS' })])[0]).toEqual([]);
    expect(
      errorsOf([
        row({ employee_code: 'NEWBOSS' }),
        row({ employee_code: 'E-2', primary_supervisor_code: 'NEWBOSS' }),
      ])[1],
    ).toEqual([]);
    expect(errorsOf([row({ primary_supervisor_code: 'NOBODY' })])[0]!.join()).toMatch(/หัวหน้า/);
    expect(errorsOf([row({ primary_supervisor_code: 'GONE' })])[0]!.join()).toMatch(/หัวหน้า/);
    expect(
      errorsOf([row({ employee_code: 'SELF', primary_supervisor_code: 'SELF' })])[0]!.join(),
    ).toMatch(/ตนเอง/);
    expect(
      errorsOf(
        [row({ primary_supervisor_code: 'HIDDEN' })],
        lookups({ allowedDepartmentIds: new Set([D_WH]) }),
      )[0]!.join(),
    ).toMatch(/หัวหน้า/);
  });

  it('detects cycles inside the file', () => {
    const errs = errorsOf([
      row({ employee_code: 'A', primary_supervisor_code: 'B' }),
      row({ employee_code: 'B', primary_supervisor_code: 'A' }),
    ]);
    expect(errs[0]!.join()).toMatch(/วน/);
    expect(errs[1]!.join()).toMatch(/วน/);
  });

  it('detects cycles combining the file with existing links', () => {
    const l = lookups({ supervisorOf: new Map([['BOSS', 'EXIST']]) }); // EXIST supervises BOSS today
    expect(
      errorsOf([row({ employee_code: 'EXIST', primary_supervisor_code: 'BOSS' })], l)[0]!.join(),
    ).toMatch(/วน/);
  });

  it('an empty supervisor cell on an existing employee means "no change"', () => {
    const [r] = parseEmployeeRows([row({ employee_code: 'EXIST' })], lookups());
    expect(r!.data!.primarySupervisorCode).toBeNull();
    expect(r!.errors).toEqual([]);
  });
});
