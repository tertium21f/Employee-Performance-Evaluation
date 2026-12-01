import { describe, expect, it } from 'vitest';
import { DEFAULT_GRADING_ITEMS } from '@/modules/grading/defaults';
import { describeBand } from '@/modules/grading/describe';

describe('describeBand', () => {
  it('reads the Requirements §5.5 default scale back in words', () => {
    expect(DEFAULT_GRADING_ITEMS.map((_, i) => describeBand(DEFAULT_GRADING_ITEMS, i))).toEqual([
      'มากกว่า 95',
      '90–95',
      '80 ถึงน้อยกว่า 90',
      '70 ถึงน้อยกว่า 80',
      '60 ถึงน้อยกว่า 70',
      '50 ถึงน้อยกว่า 60',
      'น้อยกว่า 50',
    ]);
  });
  it('handles inclusive tops, exclusive lower bounds and decimals', () => {
    const items = [
      { code: 'A', label: '', minScore: '80.5', minInclusive: true },
      { code: 'B', label: '', minScore: '60', minInclusive: false },
      { code: 'C', label: '', minScore: '0', minInclusive: true },
    ];
    expect(items.map((_, i) => describeBand(items, i))).toEqual([
      '80.5 ขึ้นไป',
      'มากกว่า 60 ถึงน้อยกว่า 80.5',
      'ไม่เกิน 60',
    ]);
  });
});
