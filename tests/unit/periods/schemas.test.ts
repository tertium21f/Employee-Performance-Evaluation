import { describe, expect, it } from 'vitest';
import { periodInput } from '@/modules/periods/schemas';

const annual = {
  code: 'annual-2026',
  name: 'Annual Evaluation 2026',
  year: 2026,
  performanceStart: '2026-01-01',
  performanceEnd: '2026-12-31',
  openDate: '2026-12-01',
  dueDate: '2026-12-15',
  approvalDueDate: '2026-12-31',
};
const paths = (o: Record<string, unknown>) => {
  const r = periodInput.safeParse({ ...annual, ...o });
  return r.success ? [] : r.error.issues.map((i) => i.path.join('.'));
};

describe('periodInput', () => {
  it('accepts the Annual Evaluation 2026 example and upper-cases the code', () => {
    const p = periodInput.parse(annual);
    expect(p).toMatchObject({
      code: 'ANNUAL-2026',
      dueDate: '2026-12-15',
      description: null,
      scoreVisibleToEvaluator: null,
    });
  });

  it('reports date order problems on the later field', () => {
    expect(paths({ performanceStart: '2027-01-01' })).toContain('performanceEnd');
    expect(paths({ dueDate: '2026-11-30' })).toContain('dueDate');
    expect(paths({ approvalDueDate: '2026-12-14' })).toContain('approvalDueDate');
  });

  it('accepts a Buddhist-era year as typed by Thai users', () => {
    expect(periodInput.parse({ ...annual, dueDate: '2569-12-15' }).dueDate).toBe('2026-12-15');
  });

  it('rejects impossible dates and years out of range', () => {
    expect(paths({ dueDate: '2026-02-30' })).toContain('dueDate');
    expect(paths({ year: 1999 })).toContain('year');
  });
});
