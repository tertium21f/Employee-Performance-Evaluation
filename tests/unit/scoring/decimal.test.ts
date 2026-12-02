import { describe, expect, it } from 'vitest';
import { D, parseDecimalStrict, toFixedHalfUp } from '@/modules/scoring/decimal';

describe('toFixedHalfUp', () => {
  it('rounds half up at the requested precision', () => {
    expect(toFixedHalfUp(D('94.995'), 2)).toBe('95.00');
    expect(toFixedHalfUp(D('2.345'), 2)).toBe('2.35');
  });

  it('pads zero', () => {
    expect(toFixedHalfUp(D('0'), 2)).toBe('0.00');
  });

  it('does not suffer binary float error', () => {
    expect(toFixedHalfUp(D('1.005'), 2)).toBe('1.01');
  });
});

describe('parseDecimalStrict', () => {
  it.each(['abc', '', '1e3', ' 5', '5.', '.5', '+5', '5,000'])('rejects %j', (v) => {
    expect(parseDecimalStrict(v)).toBeNull();
  });

  it.each([
    ['5', '5'],
    ['-1.5', '-1.5'],
    ['0.0001', '0.0001'],
  ])('accepts %j', (v, expected) => {
    expect(parseDecimalStrict(v)?.toString()).toBe(expected);
  });
});
