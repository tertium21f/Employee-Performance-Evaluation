import ExcelJS from 'exceljs';
import type { DbClient } from '@/lib/prisma-client';
import { IMPORT_COLUMNS, REQUIRED_COLUMNS } from './parse';

const DESCRIPTIONS: Record<(typeof IMPORT_COLUMNS)[number], string> = {
  employee_code: 'รหัสพนักงาน (ไม่ซ้ำ) — ถ้ามีอยู่แล้วระบบจะอัปเดตข้อมูลคนเดิม',
  first_name: 'ชื่อ',
  last_name: 'นามสกุล',
  nickname: 'ชื่อเล่น (ไม่บังคับ) — พนักงานเดิม: เว้นว่าง = ไม่เปลี่ยน',
  department_code: 'รหัสแผนก ดูได้จากชีตนี้ด้านล่าง',
  position_code: 'รหัสตำแหน่ง ต้องอยู่ในแผนกที่ระบุ หรือเป็นตำแหน่งที่ใช้ได้ทุกแผนก',
  start_date: 'วันเริ่มงาน เช่น 15/01/2567 หรือ 2024-01-15 หรือเซลล์ชนิดวันที่',
  end_date: 'วันสิ้นสุดการทำงาน (จำเป็นเมื่อสถานะเป็น RESIGNED) — พนักงานเดิม: เว้นว่าง = ไม่เปลี่ยน',
  status: 'ACTIVE, INACTIVE หรือ RESIGNED — พนักงานใหม่: เว้นว่าง = ACTIVE; พนักงานเดิม: เว้นว่าง = ไม่เปลี่ยน',
  primary_supervisor_code: 'รหัสพนักงานของหัวหน้าหลัก (มีในระบบหรือในไฟล์นี้) — เว้นว่าง = ไม่เปลี่ยน',
  remarks: 'หมายเหตุ (ไม่บังคับ) — พนักงานเดิม: เว้นว่าง = ไม่เปลี่ยน',
};

export async function buildTemplate(db: DbClient): Promise<Uint8Array> {
  const [departments, positions] = await Promise.all([
    db.department.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
    db.position.findMany({
      where: { isActive: true },
      include: { department: { select: { code: true } } },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
  ]);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Employee Performance Evaluation System';

  const ws = wb.addWorksheet('Employees', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = IMPORT_COLUMNS.map((key) => ({
    header: (REQUIRED_COLUMNS as readonly string[]).includes(key) ? `${key}*` : key,
    key,
    width: key.endsWith('_code') ? 18 : key.includes('date') ? 14 : 20,
    style: key.endsWith('_code') ? { numFmt: '@' } : {},
  }));
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2F3F1' } };
  for (let r = 2; r <= 1001; r++) {
    ws.getCell(r, IMPORT_COLUMNS.indexOf('status') + 1).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"ACTIVE,INACTIVE,RESIGNED"'],
    };
  }

  const help = wb.addWorksheet('คำแนะนำ');
  help.columns = [
    { header: 'คอลัมน์', key: 'a', width: 26 },
    { header: 'คำอธิบาย', key: 'b', width: 70 },
    { header: '', key: 'c', width: 20 },
  ];
  help.getRow(1).font = { bold: true };
  for (const key of IMPORT_COLUMNS) {
    help.addRow({
      a: (REQUIRED_COLUMNS as readonly string[]).includes(key) ? `${key} (จำเป็น)` : key,
      b: DESCRIPTIONS[key],
    });
  }
  help.addRow({});
  help.addRow({ a: 'รหัสแผนก', b: 'ชื่อแผนก' }).font = { bold: true };
  for (const d of departments) help.addRow({ a: d.code, b: d.name });
  help.addRow({});
  help.addRow({ a: 'รหัสตำแหน่ง', b: 'ชื่อตำแหน่ง', c: 'แผนก' }).font = { bold: true };
  for (const p of positions)
    help.addRow({ a: p.code, b: p.name, c: p.department?.code ?? 'ทุกแผนก' });

  return new Uint8Array(await wb.xlsx.writeBuffer());
}
