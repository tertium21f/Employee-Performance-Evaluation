export const PERIOD_STATUS_LABEL = {
  DRAFT: 'ร่าง',
  OPEN: 'เปิดประเมิน',
  CLOSED: 'ปิดแล้ว',
  ARCHIVED: 'เก็บถาวร',
} as const;
export type PeriodStatusValue = keyof typeof PERIOD_STATUS_LABEL;

export const EVALUATION_STATUS_LABEL = {
  PENDING: 'รอประเมิน',
  IN_PROGRESS: 'กำลังประเมิน',
  SUBMITTED: 'ส่งแล้ว',
  UNDER_REVIEW: 'กำลังตรวจ',
  RETURNED: 'ส่งกลับแก้ไข',
  APPROVED: 'อนุมัติแล้ว',
  CANCELLED: 'ยกเลิก',
} as const;
