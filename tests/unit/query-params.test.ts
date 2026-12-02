import { describe, expect, it } from 'vitest';
import { keepValid } from '@/lib/query-params';
import { reportQuery } from '@/modules/reports/run';

const P = '01900000-0000-7000-8000-000000000001';

describe('keepValid (Review Focus 5)', () => {
  it('drops only the bad keys and keeps the rest as given', () => {
    expect(
      keepValid(reportQuery, { periodId: P, pageSize: 'abc', status: 'XYZ', year: '2026' }),
    ).toEqual({
      query: { periodId: P, year: '2026' },
      dropped: ['pageSize', 'status'],
    });
  });
  it('drops keys the schema does not know', () => {
    expect(keepValid(reportQuery, { hack: '1', page: '2' })).toEqual({
      query: { page: '2' },
      dropped: [], // unknown keys are removed silently: only a known filter that failed is worth reporting
    });
  });
  it('keeps everything when all values are valid', () => {
    expect(keepValid(reportQuery, {}).dropped).toEqual([]);
  });
});
