import ExcelJS from 'exceljs';
import { EVALUATION_STATUS_LABEL } from '@/modules/periods/labels';
import type { FilterOptions, ReportFilters } from './facts';
import type { ColumnType, ReportResult } from './types';

export interface ExportMeta {
  title: string;
  filters: { label: string; value: string }[];
  generatedAt: Date;
  generatedBy: string;
  /** omitted for exports without score statistics (e.g. the audit log). */
  basis?: 'SCORED' | 'APPROVED';
  precision: number;
}

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const OUT_OF_SCOPE = '(ไม่อยู่ในสิทธิ์ของคุณ)';

/** Excel sheet names: ≤ 31 chars, none of []:*?/\ */
const sheetName = (title: string) =>
  title
    .replace(/[[\]:*?/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 31) || 'Report';

const numberFormat = (type: ColumnType, precision: number) => {
  const decimals = precision > 0 ? `.${'0'.repeat(precision)}` : '';
  if (type === 'score') return `0${decimals}`;
  if (type === 'percent') return `0${decimals}"%"`;
  if (type === 'date') return 'dd/mm/yyyy';
  if (type === 'datetime') return 'dd/mm/yyyy hh:mm';
  return undefined;
};

/** Converts one value to a typed cell value. Strings stay strings: ExcelJS never turns them into formulas. */
function cellValue(v: string | number | null | undefined, type: ColumnType): ExcelJS.CellValue {
  if (v === null || v === undefined || v === '') return null;
  switch (type) {
    case 'number':
    case 'score':
    case 'percent':
      return Number(v);
    case 'date':
      return new Date(`${String(v).slice(0, 10)}T00:00:00.000Z`);
    case 'datetime':
      // Excel has no time zones: store the Bangkok wall-clock time
      return new Date(Date.parse(String(v)) + BANGKOK_OFFSET_MS);
    case 'status':
      return EVALUATION_STATUS_LABEL[v as keyof typeof EVALUATION_STATUS_LABEL] ?? String(v);
    default:
      return String(v);
  }
}

const shown = (v: ExcelJS.CellValue) =>
  v instanceof Date ? 16 : v === null || v === undefined ? 0 : String(v).length;

export async function buildReportWorkbook(
  result: Pick<ReportResult, 'columns' | 'rows'>,
  meta: ExportMeta,
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Employee Performance Evaluation System';
  wb.created = meta.generatedAt;

  const ws = wb.addWorksheet(sheetName(meta.title), { views: [{ state: 'frozen', ySplit: 1 }] });
  const { columns } = result;
  ws.columns = columns.map((c) => ({
    key: c.key,
    style: numberFormat(c.type, meta.precision)
      ? { numFmt: numberFormat(c.type, meta.precision) }
      : {},
  }));
  const header = ws.addRow(columns.map((c) => c.header));
  header.font = { bold: true };
  const widths = columns.map((c) => c.header.length);
  for (const row of result.rows) {
    const values = columns.map((c) => cellValue(row[c.key], c.type));
    values.forEach((v, i) => (widths[i] = Math.max(widths[i]!, shown(v))));
    ws.addRow(values);
  }
  columns.forEach(
    (_, i) => (ws.getColumn(i + 1).width = Math.min(40, Math.max(8, widths[i]! + 2))),
  );
  if (columns.length)
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };

  const info = wb.addWorksheet('เงื่อนไข');
  info.columns = [{ width: 22 }, { width: 60 }];
  info.addRow(['รายงาน', meta.title]).font = { bold: true };
  if (meta.basis)
    info.addRow([
      'ฐานคะแนน',
      meta.basis === 'APPROVED'
        ? 'คะแนนจากแบบประเมินที่อนุมัติแล้วเท่านั้น'
        : 'คะแนนจากแบบประเมินที่ส่งแล้ว (รวมที่รออนุมัติ)',
    ]);
  for (const f of meta.filters) info.addRow([f.label, f.value]);
  info
    .addRow(['สร้างเมื่อ', new Date(meta.generatedAt.getTime() + BANGKOK_OFFSET_MS)])
    .getCell(2).numFmt = 'dd/mm/yyyy hh:mm';
  info.addRow(['สร้างโดย', meta.generatedBy]);

  return new Uint8Array(await wb.xlsx.writeBuffer());
}

/** Human-readable filters, named only from the viewer's own options (never reveals out-of-scope names). */
export function describeFilters(
  options: FilterOptions,
  f: Partial<ReportFilters>,
): { label: string; value: string }[] {
  const name = (list: { id: string; name: string }[], id: string | undefined) =>
    list.find((x) => x.id === id)?.name ?? OUT_OF_SCOPE;
  const out: { label: string; value: string }[] = [];
  if (f.periodId) out.push({ label: 'รอบการประเมิน', value: name(options.periods, f.periodId) });
  if (f.year) out.push({ label: 'ปี', value: String(f.year + 543) });
  if (f.departmentId) out.push({ label: 'แผนก', value: name(options.departments, f.departmentId) });
  if (f.positionId) out.push({ label: 'ตำแหน่ง', value: name(options.positions, f.positionId) });
  if (f.evaluatorUserId)
    out.push({ label: 'ผู้ประเมิน', value: name(options.evaluators, f.evaluatorUserId) });
  if (f.status) out.push({ label: 'สถานะ', value: EVALUATION_STATUS_LABEL[f.status] });
  if (f.approvedOnly) out.push({ label: 'ฐานคะแนน', value: 'เฉพาะที่อนุมัติแล้ว' });
  return out;
}
