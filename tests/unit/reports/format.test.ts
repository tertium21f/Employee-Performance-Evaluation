import { describe, expect, it } from 'vitest';
import { formatCell } from '@/modules/reports/format';

describe('formatCell', () => {
  it.each([
    [null, 'score', '—'],
    ['80.1', 'score', '80.10'],
    ['50', 'percent', '50.00%'],
    ['APPROVED', 'status', 'อนุมัติแล้ว'],
    ['2026-12-01', 'date', '01/12/2569'],
    [3, 'number', '3'],
    ['-5.5', 'score', '-5.50'],
    ['มานะ', 'text', 'มานะ'],
  ] as const)('%s as %s → %s', (value, type, expected) => {
    expect(formatCell(value, type)).toBe(expected);
  });
  it('formats instants in Bangkok time', () => {
    expect(formatCell('2026-12-01T09:30:00.000Z', 'datetime')).toContain('16:30');
  });
});
