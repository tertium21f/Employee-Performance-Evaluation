/** Client-safe: why auto-assign could not assign someone. */
export type SkipReason =
  | 'NO_PRIMARY_SUPERVISOR'
  | 'SUPERVISOR_HAS_NO_USER'
  | 'SUPERVISOR_NOT_EVALUATOR'
  | 'NO_TEMPLATE_RULE'
  | 'SELF_EVALUATION'
  | 'NOT_ALLOWED';

export const SKIP_REASON_TEXT: Record<SkipReason, string> = {
  NO_PRIMARY_SUPERVISOR: 'ไม่มีหัวหน้าหลัก',
  SUPERVISOR_HAS_NO_USER: 'หัวหน้าหลักยังไม่มีบัญชีผู้ใช้ที่ใช้งานได้',
  SUPERVISOR_NOT_EVALUATOR: 'บัญชีของหัวหน้าหลักไม่มีสิทธิ์ประเมิน (ตรวจ Role ของผู้ใช้)',
  NO_TEMPLATE_RULE: 'ไม่มี Template ที่ตรงกับแผนก/ตำแหน่ง',
  SELF_EVALUATION: 'หัวหน้าหลักเป็นบัญชีของพนักงานคนนี้เอง',
  NOT_ALLOWED: 'มอบหมายไม่ได้',
};
