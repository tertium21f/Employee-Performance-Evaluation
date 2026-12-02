export const PERIOD_TABS = [
  ['info', 'ข้อมูลรอบ'],
  ['rules', 'Template'],
  ['participants', 'ผู้เข้าร่วมและการมอบหมาย'],
  ['readiness', 'ตรวจความพร้อม'],
] as const;
export type PeriodTab = (typeof PERIOD_TABS)[number][0];
