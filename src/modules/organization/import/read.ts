import ExcelJS from 'exceljs';
import { fromDateOnly } from '@/lib/dates';
import { AppError } from '@/lib/errors';
import { assertZipWithinLimits } from './zip-guard';
import {
  cellText,
  IMPORT_COLUMNS,
  REQUIRED_COLUMNS,
  type ImportColumn,
  type RawRow,
} from './parse';

export const MAX_IMPORT_ROWS = 1000;
/** Upper bound for the inflated workbook (all XML parts together). */
export const MAX_INFLATED_BYTES = 40 * 1024 * 1024;
/** Longest cell kept; longer values are cut to MAX_CELL_LENGTH + 1 so the parser reports them. */
export const MAX_CELL_LENGTH = 1000;

/** "Employee Code *" → "employee_code" */
export function normalizeHeader(value: unknown): string {
  return cellText(value)
    .toLowerCase()
    .replace(/\*/g, '')
    .trim()
    .replace(/[\s-]+/g, '_');
}

function cellString(value: unknown): string {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : fromDateOnly(value);
  if (value && typeof value === 'object' && 'result' in value)
    return cellString((value as { result: unknown }).result);
  return cellText(value);
}

/** Reads the first worksheet into normalised string rows (dates → YYYY-MM-DD, blank rows skipped). */
export async function readWorkbook(
  bytes: Uint8Array,
  opts: { maxInflatedBytes?: number } = {},
): Promise<RawRow[]> {
  assertZipWithinLimits(bytes, opts.maxInflatedBytes ?? MAX_INFLATED_BYTES);
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(Buffer.from(bytes) as unknown as ArrayBuffer);
  } catch {
    throw new AppError('VALIDATION', 'ไม่สามารถอ่านไฟล์ได้ กรุณาใช้ไฟล์ Excel (.xlsx) จากแบบฟอร์มของระบบ');
  }
  const ws = wb.getWorksheet('Employees') ?? wb.worksheets[0];
  if (!ws) throw new AppError('VALIDATION', 'ไม่พบข้อมูลในไฟล์');

  const columns = new Map<number, ImportColumn>();
  ws.getRow(1).eachCell({ includeEmpty: false }, (cell, col) => {
    const key = normalizeHeader(cell.value);
    if ((IMPORT_COLUMNS as readonly string[]).includes(key)) columns.set(col, key as ImportColumn);
  });
  const found = new Set(columns.values());
  const missing = REQUIRED_COLUMNS.filter((c) => !found.has(c));
  if (missing.length > 0) {
    throw new AppError('VALIDATION', `ไม่พบคอลัมน์ที่จำเป็น: ${missing.join(', ')}`, {
      columns: missing,
    });
  }

  const rows: RawRow[] = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const cells: RawRow['cells'] = {};
    for (const [col, key] of columns) {
      const text = cellString(row.getCell(col).value).slice(0, MAX_CELL_LENGTH + 1);
      if (text) cells[key] = text;
    }
    if (Object.keys(cells).length === 0) continue;
    rows.push({ rowNumber: r, cells });
    if (rows.length > MAX_IMPORT_ROWS) {
      throw new AppError('VALIDATION', `นำเข้าได้ไม่เกิน ${MAX_IMPORT_ROWS} แถวต่อไฟล์`);
    }
  }
  return rows;
}
