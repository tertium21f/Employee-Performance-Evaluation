export const VERSION_STATUS_LABEL = {
  DRAFT: 'ร่าง',
  PUBLISHED: 'เผยแพร่แล้ว',
  ARCHIVED: 'เก็บถาวร',
} as const;
export type VersionStatusValue = keyof typeof VERSION_STATUS_LABEL;
