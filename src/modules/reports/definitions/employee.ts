import type { ReportDefinition } from '../registry';

export const employeeReport: ReportDefinition = {
  type: 'employee',
  build: ({ facts }) => ({
    columns: [
      { key: 'periodName', header: 'รอบ', type: 'text' },
      { key: 'employeeCode', header: 'รหัส', type: 'text' },
      { key: 'employeeName', header: 'พนักงาน', type: 'text' },
      { key: 'departmentName', header: 'แผนก', type: 'text' },
      { key: 'positionName', header: 'ตำแหน่ง', type: 'text' },
      { key: 'evaluatorName', header: 'ผู้ประเมิน', type: 'text' },
      { key: 'approverName', header: 'ผู้อนุมัติ', type: 'text' },
      { key: 'template', header: 'แบบประเมิน', type: 'text' },
      { key: 'status', header: 'สถานะ', type: 'status' },
      { key: 'finalScore', header: 'คะแนนรวม', type: 'score' },
      { key: 'grade', header: 'เกรด', type: 'text' },
      { key: 'submittedAt', header: 'ส่งเมื่อ', type: 'datetime' },
      { key: 'approvedAt', header: 'อนุมัติเมื่อ', type: 'datetime' },
    ],
    rows: facts.map((f) => ({
      id: f.id,
      periodName: f.periodName,
      employeeCode: f.employeeCode,
      employeeName: f.employeeName,
      departmentName: f.departmentName,
      positionName: f.positionName,
      evaluatorName: f.evaluatorName,
      approverName: f.approverName,
      template: `${f.templateName} v${f.templateVersionNo}`,
      status: f.status,
      finalScore: f.finalScore,
      grade: f.gradeCode ? `${f.gradeCode} (${f.gradeLabel ?? ''})` : null,
      submittedAt: f.submittedAt,
      approvedAt: f.approvedAt,
    })),
  }),
};
