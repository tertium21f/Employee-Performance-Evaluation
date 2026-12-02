import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GRADING_ITEMS,
  gradeFor,
  validateGradingScale,
  type GradeItem,
} from '@/modules/grading';
import { D, toFixedHalfUp } from '@/modules/scoring';

const grade = (score: string) => gradeFor(score, DEFAULT_GRADING_ITEMS).code;

describe('gradeFor with the default scale (Spec §5.5)', () => {
  it.each([
    ['100', 'A+'],
    ['95.01', 'A+'],
    ['95.00', 'A'],
    ['90.00', 'A'],
    ['89.99', 'B'],
    ['80', 'B'],
    ['79.99', 'C'],
    ['70', 'C'],
    ['60', 'D'],
    ['50', 'E'],
    ['49.99', 'F'],
    ['0', 'F'],
  ])('%s → %s', (score, expected) => {
    expect(grade(score)).toBe(expected);
  });

  it.each(['100.01', '-1'])('throws for out-of-range score %s', (score) => {
    expect(() => grade(score)).toThrow(RangeError);
  });

  it('grades after rounding to the configured precision', () => {
    expect(grade(toFixedHalfUp(D('94.995'), 2))).toBe('A');
    expect(grade(toFixedHalfUp(D('95.005'), 2))).toBe('A+');
    expect(grade(toFixedHalfUp(D('89.995'), 2))).toBe('A');
  });
});

describe('validateGradingScale', () => {
  it('accepts the default scale', () => {
    expect(validateGradingScale(DEFAULT_GRADING_ITEMS)).toEqual([]);
  });

  it('rejects an empty scale', () => {
    expect(validateGradingScale([])).toEqual([{ code: 'EMPTY' }]);
  });

  it('rejects items that are not strictly descending', () => {
    const items: GradeItem[] = [
      { code: 'A', label: 'A', minScore: '80', minInclusive: true },
      { code: 'B', label: 'B', minScore: '90', minInclusive: true },
      { code: 'F', label: 'F', minScore: '0', minInclusive: true },
    ];
    expect(validateGradingScale(items)).toContainEqual({ code: 'NOT_DESCENDING', index: 1 });
  });

  it('allows an exclusive threshold directly above an inclusive one at the same score', () => {
    const items: GradeItem[] = [
      { code: 'A', label: 'A', minScore: '50', minInclusive: false },
      { code: 'B', label: 'B', minScore: '50', minInclusive: true },
      { code: 'F', label: 'F', minScore: '0', minInclusive: true },
    ];
    expect(validateGradingScale(items)).toEqual([]);
  });

  it('rejects a lowest band that does not start at inclusive 0', () => {
    const items: GradeItem[] = [
      { code: 'A', label: 'A', minScore: '50', minInclusive: true },
      { code: 'F', label: 'F', minScore: '10', minInclusive: true },
    ];
    expect(validateGradingScale(items)).toContainEqual({ code: 'LOWEST_NOT_ZERO_INCLUSIVE' });
    const exclusiveZero: GradeItem[] = [
      { code: 'F', label: 'F', minScore: '0', minInclusive: false },
    ];
    expect(validateGradingScale(exclusiveZero)).toContainEqual({
      code: 'LOWEST_NOT_ZERO_INCLUSIVE',
    });
  });

  it('rejects duplicate codes and out-of-range thresholds', () => {
    const items: GradeItem[] = [
      { code: 'A', label: 'A', minScore: '101', minInclusive: true },
      { code: 'A', label: 'A2', minScore: '50', minInclusive: true },
      { code: 'F', label: 'F', minScore: '0', minInclusive: true },
    ];
    const issues = validateGradingScale(items);
    expect(issues).toContainEqual({ code: 'OUT_OF_RANGE', index: 0 });
    expect(issues).toContainEqual({ code: 'DUPLICATE_CODE', index: 1 });
  });
});
