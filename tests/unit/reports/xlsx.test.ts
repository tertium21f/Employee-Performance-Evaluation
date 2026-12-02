import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildReportWorkbook, describeFilters } from '@/modules/reports/xlsx';
import type { ReportColumn } from '@/modules/reports/types';

const columns: ReportColumn[] = [
  { key: 'name', header: 'พนักงาน', type: 'text' },
  { key: 'score', header: 'คะแนนรวม', type: 'score' },
  { key: 'rate', header: '% เสร็จ', type: 'percent' },
  { key: 'due', header: 'กำหนด', type: 'date' },
  { key: 'at', header: 'ส่งเมื่อ', type: 'datetime' },
  { key: 'status', header: 'สถานะ', type: 'status' },
];
const meta = {
  title: 'Employee Evaluation Report',
  filters: [{ label: 'รอบ', value: 'Annual 2026' }],
  generatedAt: new Date('2026-12-01T03:00:00Z'),
  generatedBy: 'HR Demo',
  basis: 'SCORED' as const,
  precision: 2,
};

async function read(bytes: Uint8Array) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(bytes) as unknown as ArrayBuffer);
  return wb;
}

describe('buildReportWorkbook', () => {
  it('writes typed cells under a frozen header', async () => {
    const wb = await read(
      await buildReportWorkbook(
        {
          columns,
          rows: [
            {
              name: 'มานะ ตรวจดี',
              score: '80.13',
              rate: '50.00',
              due: '2026-12-15',
              at: '2026-12-01T09:30:00.000Z',
              status: 'APPROVED',
            },
          ],
        },
        meta,
      ),
    );
    const ws = wb.worksheets[0]!;
    expect(ws.name).toBe('Employee Evaluation Report');
    expect(ws.getRow(1).values).toEqual([undefined, ...columns.map((c) => c.header)]);
    const r = ws.getRow(2);
    expect(r.getCell(1).value).toBe('มานะ ตรวจดี');
    expect(r.getCell(2).value).toBe(80.13);
    expect(r.getCell(2).numFmt).toBe('0.00');
    expect(r.getCell(3).value).toBe(50);
    expect(r.getCell(4).value).toBeInstanceOf(Date);
    expect((r.getCell(4).value as Date).toISOString().slice(0, 10)).toBe('2026-12-15');
    // datetime is written as Bangkok wall time (UTC+7)
    expect((r.getCell(5).value as Date).toISOString().slice(11, 16)).toBe('16:30');
    expect(r.getCell(6).value).toBe('อนุมัติแล้ว');
    const info = wb.getWorksheet('เงื่อนไข')!;
    const text = info.getSheetValues().flat().join(' ');
    expect(text).toContain('Annual 2026');
    expect(text).toContain('HR Demo');
    expect(text).toContain('ส่งแล้ว');
  });

  it('never writes formulas (Review Focus 5)', async () => {
    const bad = ['=HYPERLINK("http://x","y")', '+66', '-1', '@a'];
    const wb = await read(
      await buildReportWorkbook(
        { columns: [columns[0]!], rows: bad.map((name) => ({ name })) },
        meta,
      ),
    );
    const ws = wb.worksheets[0]!;
    bad.forEach((v, i) => {
      const cell = ws.getRow(i + 2).getCell(1);
      expect(cell.type).toBe(ExcelJS.ValueType.String);
      expect(cell.formula).toBeUndefined();
      expect(cell.value).toBe(v);
    });
  });

  it('writes a header-only sheet for no rows (Review Focus 3)', async () => {
    const wb = await read(await buildReportWorkbook({ columns, rows: [] }, meta));
    expect(wb.worksheets[0]!.actualRowCount).toBe(1);
  });

  it('keeps sheet names legal', async () => {
    const wb = await read(
      await buildReportWorkbook(
        { columns, rows: [] },
        { ...meta, title: 'A/B: [C]? * long name over thirty-one chars' },
      ),
    );
    expect(wb.worksheets[0]!.name).not.toMatch(/[[\]:*?/\\]/);
    expect(wb.worksheets[0]!.name.length).toBeLessThanOrEqual(31);
  });
});

describe('describeFilters', () => {
  it('names filters from the viewer’s own options', () => {
    const options = {
      periods: [{ id: 'p1', name: 'Annual 2026', year: 2026, status: 'OPEN' as const }],
      departments: [{ id: 'd1', name: 'คลัง' }],
      positions: [],
      evaluators: [],
      years: [2026],
    };
    expect(
      describeFilters(options, {
        periodId: 'p1',
        departmentId: 'dx',
        status: 'APPROVED',
        approvedOnly: true,
      }),
    ).toEqual([
      { label: 'รอบการประเมิน', value: 'Annual 2026' },
      { label: 'แผนก', value: '(ไม่อยู่ในสิทธิ์ของคุณ)' },
      { label: 'สถานะ', value: 'อนุมัติแล้ว' },
      { label: 'ฐานคะแนน', value: 'เฉพาะที่อนุมัติแล้ว' },
    ]);
  });
});
