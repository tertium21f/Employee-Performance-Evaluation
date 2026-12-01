import { daysOverdue, waitingOn } from '../aggregate';
import type { ReportDefinition } from '../registry';

export const outstandingReport: ReportDefinition = {
  type: 'outstanding',
  build: ({ facts, today }) => ({
    columns: [
      { key: 'periodName', header: 'รอบ', type: 'text' },
      { key: 'employeeCode', header: 'รหัส', type: 'text' },
      { key: 'employeeName', header: 'พนักงาน', type: 'text' },
      { key: 'departmentName', header: 'แผนก', type: 'text' },
      { key: 'status', header: 'สถานะ', type: 'status' },
      { key: 'waitingFor', header: 'รอใคร', type: 'text' },
      { key: 'holder', header: 'ผู้ที่ต้องดำเนินการ', type: 'text' },
      { key: 'due', header: 'กำหนด', type: 'date' },
      { key: 'daysOverdue', header: 'เลยกำหนด (วัน)', type: 'number' },
    ],
    rows: facts.flatMap((f) => {
      const w = waitingOn(f);
      if (!w) return [];
      return [
        {
          id: f.id,
          periodName: f.periodName,
          employeeCode: f.employeeCode,
          employeeName: f.employeeName,
          departmentName: f.departmentName,
          status: f.status,
          waitingFor: w.who === 'EVALUATOR' ? 'ผู้ประเมิน' : 'ผู้อนุมัติ',
          holder: w.who === 'EVALUATOR' ? f.evaluatorName : (f.approverName ?? '—'),
          due: w.due,
          daysOverdue: f.periodStatus === 'OPEN' ? daysOverdue(w.due, today) : 0,
        },
      ];
    }),
  }),
};
