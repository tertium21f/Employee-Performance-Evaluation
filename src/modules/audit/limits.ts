/** Client-safe export limit of the audit log (D-74). */
export const AUDIT_EXPORT_LIMIT = 50_000;

/** Whether the current filter can be exported, and the hint to show when it cannot (final review I5). */
export function auditExportState(total: number): { allowed: boolean; hint: string | null } {
  if (total === 0) return { allowed: false, hint: 'ไม่มีรายการให้ส่งออก' };
  if (total > AUDIT_EXPORT_LIMIT)
    return {
      allowed: false,
      hint: `ส่งออกได้ครั้งละไม่เกิน ${AUDIT_EXPORT_LIMIT.toLocaleString('th-TH')} รายการ — กรุณากรองช่วงวันที่ให้แคบลง`,
    };
  return { allowed: true, hint: null };
}
