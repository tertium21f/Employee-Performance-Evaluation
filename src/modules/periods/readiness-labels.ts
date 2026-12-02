/** Client-safe readiness types and labels (readiness.ts itself reads the database). */
export type ReadinessCode =
  | 'NO_PARTICIPANTS'
  | 'NO_GRADING_SCALE'
  | 'NOT_ASSIGNED'
  | 'NO_APPROVER'
  | 'EVALUATOR_INACTIVE'
  | 'EVALUATOR_NO_PERMISSION'
  | 'SELF_EVALUATION'
  | 'SELF_APPROVAL'
  | 'TEMPLATE_NOT_PUBLISHED'
  | 'EMPLOYEE_NOT_ACTIVE'
  | 'OUT_OF_SCOPE';

export interface ReadinessIssue {
  code: ReadinessCode;
  employeeId?: string;
  employeeCode?: string;
  employeeName?: string;
  message: string;
}

export const READINESS_GROUP_LABEL: Record<ReadinessCode, string> = {
  NO_PARTICIPANTS: 'ยังไม่มีผู้เข้าร่วม',
  NO_GRADING_SCALE: 'ไม่มีเกณฑ์เกรด',
  NOT_ASSIGNED: 'ยังไม่มีผู้ประเมิน / Template',
  NO_APPROVER: 'ไม่มีผู้อนุมัติ',
  EVALUATOR_INACTIVE: 'ผู้ประเมินถูกปิดใช้งาน',
  EVALUATOR_NO_PERMISSION: 'ผู้ประเมินไม่มีสิทธิ์ประเมิน',
  SELF_EVALUATION: 'ประเมินตนเอง',
  SELF_APPROVAL: 'ผู้ประเมินและผู้อนุมัติเป็นคนเดียวกัน',
  TEMPLATE_NOT_PUBLISHED: 'Template ไม่ได้อยู่ในสถานะเผยแพร่',
  EMPLOYEE_NOT_ACTIVE: 'พนักงานไม่ได้ ACTIVE',
  OUT_OF_SCOPE: 'พนักงานนอกขอบเขตข้อมูลของคุณ',
};
