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
  employees: Map<
    string,
    {
      id: string;
      departmentId: string;
      positionId: string;
      inScope: boolean;
      active: boolean;
      status: EmploymentStatusValue;
      endDate: string | null;
    }
  >;
  allowedDepartmentIds: Set<string> | 'ALL';
  /** current active primary links: employeeCode → supervisorCode */
  supervisorOf: Map<string, string>;
}

export type RowAction = 'CREATE' | 'UPDATE';
export interface ParsedRowData {
  employeeCode: string;
  firstName: string;
  lastName: string;
  /** For UPDATE rows `undefined` = cell left blank → keep the current value (D-30). */
  nickname?: string | null;
  departmentId: string;
  positionId: string;
  startDate: string;
  endDate?: string | null;
  status?: EmploymentStatusValue;
  /** null = leave unchanged (existing) / none (new) */
  primarySupervisorCode: string | null;
  remarks?: string | null;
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
/** Same limits as the employee form (employees.ts). */
const MAX_LENGTH: Partial<Record<ImportColumn, number>> = {
  first_name: 100,
  last_name: 100,
  nickname: 50,
  remarks: 1000,
};
/** Raw values quoted in error messages are shortened so a hostile cell cannot bloat the preview. */
const quote = (v: string) => (v.length > 40 ? `${v.slice(0, 40)}…` : v);

export function parseEmployeeRows(rows: RawRow[], lookups: ImportLookups): ParsedRow[] {
  const codeCount = new Map<string, number>();
  for (const r of rows) {
    const c = (r.cells.employee_code ?? '').trim();
    if (c) codeCount.set(c, (codeCount.get(c) ?? 0) + 1);
  }
  const fileStatus = new Map<string, string>();
  for (const r of rows) {
    const c = (r.cells.employee_code ?? '').trim();
    if (c) {
      const current = lookups.employees.get(c)?.status;
      fileStatus.set(c, (r.cells.status ?? '').trim().toUpperCase() || current || 'ACTIVE');
    }
  }

  const parsed: ParsedRow[] = rows.map((r) => {
    const get = (k: ImportColumn) => (r.cells[k] ?? '').trim();
    const errors: string[] = [];
    for (const col of REQUIRED_COLUMNS) if (!get(col)) errors.push(`กรุณากรอก${LABEL[col]}`);
    for (const [col, max] of Object.entries(MAX_LENGTH) as [ImportColumn, number][]) {
      if (get(col).length > max) errors.push(`${LABEL[col]}ยาวเกิน ${max} ตัวอักษร`);
    }

    const employeeCode = get('employee_code');
    if (employeeCode && !employeeCodeSchema.safeParse(employeeCode).success) {
      errors.push('รหัสพนักงานใช้ได้เฉพาะ A-Z, a-z, 0-9, จุด, ขีด และขีดล่าง (ไม่เกิน 30 ตัว)');
    }
    if (employeeCode && (codeCount.get(employeeCode) ?? 0) > 1)
      errors.push('รหัสพนักงานซ้ำกับแถวอื่นในไฟล์');

    const existing = employeeCode ? lookups.employees.get(employeeCode) : undefined;
    if (existing && !existing.inScope) errors.push('พนักงานเดิมอยู่นอกขอบเขตข้อมูลของคุณ');

    const statusCell = get('status').toUpperCase();
    const fileStatusValue = statusCell
      ? (EMPLOYMENT_STATUSES as readonly string[]).includes(statusCell)
        ? (statusCell as EmploymentStatusValue)
        : null
      : undefined;
    if (fileStatusValue === null) {
      errors.push(`สถานะ "${quote(get('status'))}" ไม่ถูกต้อง (ACTIVE, INACTIVE หรือ RESIGNED)`);
    }
    // blank status: existing employees keep theirs, new ones start ACTIVE
    const status: EmploymentStatusValue | null =
      fileStatusValue === null ? null : (fileStatusValue ?? existing?.status ?? 'ACTIVE');

    const deptCode = get('department_code').toUpperCase();
    const dept = deptCode ? lookups.departments.get(deptCode) : undefined;
    // a non-active employee may stay where they are even after that department was deactivated
    const keepsInactiveDept =
      !!existing && !!dept && existing.departmentId === dept.id && status !== 'ACTIVE';
    if (deptCode && (!dept || (!dept.active && !keepsInactiveDept)))
      errors.push(`ไม่พบรหัสแผนก "${quote(deptCode)}" หรือแผนกถูกปิดใช้งาน`);
    if (
      dept &&
      lookups.allowedDepartmentIds !== 'ALL' &&
      !lookups.allowedDepartmentIds.has(dept.id)
    ) {
      errors.push('แผนกนี้อยู่นอกขอบเขตข้อมูลของคุณ');
    }

    const posCode = get('position_code').toUpperCase();
    const pos = posCode ? lookups.positions.get(posCode) : undefined;
    const keepsInactivePos =
      !!existing && !!pos && existing.positionId === pos.id && status !== 'ACTIVE';
    if (posCode && (!pos || (!pos.active && !keepsInactivePos)))
      errors.push(`ไม่พบรหัสตำแหน่ง "${quote(posCode)}" หรือตำแหน่งถูกปิดใช้งาน`);
    if (pos && dept && pos.departmentId && pos.departmentId !== dept.id)
      errors.push('ตำแหน่งไม่อยู่ในแผนกที่ระบุ');

    const startRaw = get('start_date');
    const startDate = startRaw ? parseFlexibleDate(startRaw) : null;
    if (startRaw && !startDate) errors.push(`วันเริ่มงาน "${quote(startRaw)}" ไม่ถูกต้อง`);
    const endRaw = get('end_date');
    const fileEnd = endRaw ? parseFlexibleDate(endRaw) : null;
    if (endRaw && !fileEnd) errors.push(`วันสิ้นสุดการทำงาน "${quote(endRaw)}" ไม่ถูกต้อง`);
    const endDate = endRaw ? fileEnd : (existing?.endDate ?? null); // merged value for validation
    if (startDate && endDate && endDate < startDate) errors.push('วันสิ้นสุดการทำงานต้องไม่ก่อนวันเริ่มงาน');
    if (status === 'RESIGNED' && !endDate) errors.push('พนักงานที่ลาออกต้องระบุวันสิ้นสุดการทำงาน');

    const supCode = get('primary_supervisor_code');
    if (supCode) {
      if (supCode === employeeCode) errors.push('หัวหน้าหลักเป็นตนเองไม่ได้');
      else {
        const inDb = lookups.employees.get(supCode);
        const inFile = fileStatus.get(supCode);
        if (inFile !== undefined) {
          if (inFile !== 'ACTIVE') errors.push(`หัวหน้าหลัก "${quote(supCode)}" ต้องมีสถานะ ACTIVE`);
        } else if (!inDb) errors.push(`ไม่พบหัวหน้าหลักรหัส "${quote(supCode)}"`);
        else if (!inDb.inScope) errors.push(`หัวหน้าหลัก "${quote(supCode)}" อยู่นอกขอบเขตข้อมูลของคุณ`);
        else if (!inDb.active) errors.push(`หัวหน้าหลัก "${quote(supCode)}" ต้องมีสถานะ ACTIVE`);
      }
    }

    const data: ParsedRowData | null =
      errors.length === 0 && dept && pos && startDate && status
        ? {
            employeeCode,
            firstName: get('first_name'),
            lastName: get('last_name'),
            nickname: get('nickname') || (existing ? undefined : null),
            departmentId: dept.id,
            positionId: pos.id,
            startDate,
            endDate: endRaw ? fileEnd : existing ? undefined : null,
            status: fileStatusValue ?? (existing ? undefined : 'ACTIVE'),
            primarySupervisorCode: supCode || null,
            remarks: get('remarks') || (existing ? undefined : null),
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
