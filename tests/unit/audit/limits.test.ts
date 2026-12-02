import { describe, expect, it } from 'vitest';
import { AUDIT_EXPORT_LIMIT, auditExportState } from '@/modules/audit/limits';

describe('auditExportState (final review I5)', () => {
  it('blocks the download above the limit with a hint instead of saving an error file', () => {
    expect(auditExportState(AUDIT_EXPORT_LIMIT + 1)).toEqual({
      allowed: false,
      hint: expect.stringContaining('กรุณากรองช่วงวันที่ให้แคบลง'),
    });
    expect(auditExportState(AUDIT_EXPORT_LIMIT)).toEqual({ allowed: true, hint: null });
    expect(auditExportState(0).allowed).toBe(false);
  });
});
