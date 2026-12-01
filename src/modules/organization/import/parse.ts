import { parseFlexibleDate } from '@/lib/dates';
import { employeeCodeSchema, EMPLOYMENT_STATUSES, type EmploymentStatusValue } from '../employees';

/** Column keys after header normalisation (see `normalizeHeader`). */
export const IMPORT_COLUMNS = [
  'employee_code',
  'first_name',
  'last_name',
  'nickname',
  'department_code',
  'position_code',
  'start_date',
  'end_date',
  'status',
  'primary_supervisor_code',
  'remarks',
] as const;
export const REQUIRED_COLUMNS = [
  'employee_code',
  'first_name',
  'last_name',
  'department_code',
  'position_code',
  'start_date',
] as const;
export type ImportColumn = (typeof IMPORT_COLUMNS)[number];

const LABEL: Record<ImportColumn, string> = {
  employee_code: 'รหัสพนักงาน',
  first_name: 'ชื่อ',
  last_name: 'นามสกุล',
  nickname: 'ชื่อเล่น',
  department_code: 'รหัสแผนก',
  position_code: 'รหัสตำแหน่ง',
  start_date: 'วันเริ่มงาน',
  end_date: 'วันสิ้นสุดการทำงาน',
  status: 'สถานะ',
  primary_supervisor_code: 'รหัสหัวหน้าหลัก',
  remarks: 'หมายเหตุ',
};

/** Cells are already normalised to strings by `readWorkbook` (dates as YYYY-MM-DD). */
export interface RawRow {
  rowNumber: number;
  cells: Partial<Record<ImportColumn, string>>;
}

export interface ImportLookups {
  departments: Map<string, { id: string; active: boolean }>;
  positions: Map<string, { id: string; departmentId: string | null; active: boolean }>;
  employees: Map<string, { id: string; departmentId: string; inScope: boolean; active: boolean }>;
  allowedDepartmentIds: Set<string> | 'ALL';
  /** current active primary links: employeeCode → supervisorCode */
  supervisorOf: Map<string, string>;
}

export type RowAction = 'CREATE' | 'UPDATE';
export interface ParsedRowData {
  employeeCode: string;
  firstName: string;
  lastName: string;
  nickname: string | null;
  departmentId: string;
  positionId: string;
  startDate: string;
  endDate: string | null;
  status: EmploymentStatusValue;
  /** null = leave unchanged (existing) / none (new) */
  primarySupervisorCode: string | null;
  remarks: string | null;
}
export interface ParsedRow {
  rowNumber: number;
  employeeCode: string;
  /** values as typed in the file, for showing rows that failed validation */
  display: { name: string; startDate: string };
  action: RowAction | null;
  data: ParsedRowData | null;
  errors: string[];
}

/** Turns an ExcelJS cell value into trimmed text (numbers keep no trailing .0). */
export function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).trim();
  if (value instanceof Date) return '';
  if (typeof value === 'object') {
    const v = value as { richText?: { text: string }[]; result?: unknown; text?: unknown };
    if (Array.isArray(v.richText))
      return v.richText
        .map((r) => r.text)
        .join('')
        .trim();
    if ('result' in v) return cellText(v.result);
    if (typeof v.text === 'string') return v.text.trim();
  }
  return '';
}

const MAX_CHAIN = 1000;

export function parseEmployeeRows(rows: RawRow[], lookups: ImportLookups): ParsedRow[] {
  const codeCount = new Map<string, number>();
  for (const r of rows) {
    const c = (r.cells.employee_code ?? '').trim();
    if (c) codeCount.set(c, (codeCount.get(c) ?? 0) + 1);
  }
  const fileStatus = new Map<string, string>();
  for (const r of rows) {
    const c = (r.cells.employee_code ?? '').trim();
    if (c) fileStatus.set(c, (r.cells.status ?? '').trim().toUpperCase() || 'ACTIVE');
  }

  const parsed: ParsedRow[] = rows.map((r) => {
    const get = (k: ImportColumn) => (r.cells[k] ?? '').trim();
    const errors: string[] = [];
    for (const col of REQUIRED_COLUMNS) if (!get(col)) errors.push(`กรุณากรอก${LABEL[col]}`);

    const employeeCode = get('employee_code');
    if (employeeCode && !employeeCodeSchema.safeParse(employeeCode).success) {
      errors.push('รหัสพนักงานใช้ได้เฉพาะ A-Z, a-z, 0-9, จุด, ขีด และขีดล่าง (ไม่เกิน 30 ตัว)');
    }
    if (employeeCode && (codeCount.get(employeeCode) ?? 0) > 1)
      errors.push('รหัสพนักงานซ้ำกับแถวอื่นในไฟล์');

    const existing = employeeCode ? lookups.employees.get(employeeCode) : undefined;
    if (existing && !existing.inScope) errors.push('พนักงานเดิมอยู่นอกขอบเขตข้อมูลของคุณ');

    const deptCode = get('department_code').toUpperCase();
    const dept = deptCode ? lookups.departments.get(deptCode) : undefined;
    if (deptCode && (!dept || !dept.active))
      errors.push(`ไม่พบรหัสแผนก "${deptCode}" หรือแผนกถูกปิดใช้งาน`);
    if (
      dept &&
      lookups.allowedDepartmentIds !== 'ALL' &&
      !lookups.allowedDepartmentIds.has(dept.id)
    ) {
      errors.push('แผนกนี้อยู่นอกขอบเขตข้อมูลของคุณ');
    }

    const posCode = get('position_code').toUpperCase();
    const pos = posCode ? lookups.positions.get(posCode) : undefined;
    if (posCode && (!pos || !pos.active))
      errors.push(`ไม่พบรหัสตำแหน่ง "${posCode}" หรือตำแหน่งถูกปิดใช้งาน`);
    if (pos && dept && pos.departmentId && pos.departmentId !== dept.id)
      errors.push('ตำแหน่งไม่อยู่ในแผนกที่ระบุ');

    const startRaw = get('start_date');
    const startDate = startRaw ? parseFlexibleDate(startRaw) : null;
    if (startRaw && !startDate) errors.push(`วันเริ่มงาน "${startRaw}" ไม่ถูกต้อง`);
    const endRaw = get('end_date');
    const endDate = endRaw ? parseFlexibleDate(endRaw) : null;
    if (endRaw && !endDate) errors.push(`วันสิ้นสุดการทำงาน "${endRaw}" ไม่ถูกต้อง`);
    if (startDate && endDate && endDate < startDate) errors.push('วันสิ้นสุดการทำงานต้องไม่ก่อนวันเริ่มงาน');

    const statusRaw = get('status').toUpperCase() || 'ACTIVE';
    const status = (EMPLOYMENT_STATUSES as readonly string[]).includes(statusRaw)
      ? (statusRaw as EmploymentStatusValue)
      : null;
    if (!status) errors.push(`สถานะ "${get('status')}" ไม่ถูกต้อง (ACTIVE, INACTIVE หรือ RESIGNED)`);
    if (status === 'RESIGNED' && !endDate) errors.push('พนักงานที่ลาออกต้องระบุวันสิ้นสุดการทำงาน');

    const supCode = get('primary_supervisor_code');
    if (supCode) {
      if (supCode === employeeCode) errors.push('หัวหน้าหลักเป็นตนเองไม่ได้');
      else {
        const inDb = lookups.employees.get(supCode);
        const inFile = fileStatus.get(supCode);
        if (inFile !== undefined) {
          if (inFile !== 'ACTIVE') errors.push(`หัวหน้าหลัก "${supCode}" ต้องมีสถานะ ACTIVE`);
        } else if (!inDb) errors.push(`ไม่พบหัวหน้าหลักรหัส "${supCode}"`);
        else if (!inDb.inScope) errors.push(`หัวหน้าหลัก "${supCode}" อยู่นอกขอบเขตข้อมูลของคุณ`);
        else if (!inDb.active) errors.push(`หัวหน้าหลัก "${supCode}" ต้องมีสถานะ ACTIVE`);
      }
    }

    const data: ParsedRowData | null =
      errors.length === 0 && dept && pos && startDate && status
        ? {
            employeeCode,
            firstName: get('first_name'),
            lastName: get('last_name'),
            nickname: get('nickname') || null,
            departmentId: dept.id,
            positionId: pos.id,
            startDate,
            endDate,
            status,
            primarySupervisorCode: supCode || null,
            remarks: get('remarks') || null,
          }
        : null;
    return {
      rowNumber: r.rowNumber,
      employeeCode,
      display: { name: `${get('first_name')} ${get('last_name')}`.trim(), startDate: startRaw },
      action: employeeCode ? (existing ? 'UPDATE' : 'CREATE') : null,
      data,
      errors,
    };
  });

  // Cycle check on the final reporting graph: today's links overridden by the file.
  const finalSup = new Map(lookups.supervisorOf);
  for (const r of rows) {
    const code = (r.cells.employee_code ?? '').trim();
    const sup = (r.cells.primary_supervisor_code ?? '').trim();
    if (code && sup) finalSup.set(code, sup);
  }
  for (const p of parsed) {
    const start = finalSup.get(p.employeeCode);
    if (!p.employeeCode || !start || start === p.employeeCode) continue;
    let current: string | undefined = start;
    for (let i = 0; current && i < MAX_CHAIN; i++) {
      if (current === p.employeeCode) {
        p.errors.push('สายบังคับบัญชาวนกลับมาที่พนักงานคนนี้');
        p.data = null;
        break;
      }
      current = finalSup.get(current);
    }
  }
  return parsed;
}
