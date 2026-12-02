import { describe, expect, it } from 'vitest';
import { formatThaiDate, fromDateOnly, parseFlexibleDate, toDateOnly } from '@/lib/dates';

describe('parseFlexibleDate', () => {
  it.each([
    ['2024-01-15', '2024-01-15'],
    ['2567-01-15', '2024-01-15'],
    ['15/01/2567', '2024-01-15'],
    ['15/1/2024', '2024-01-15'],
    [' 15/01/2024 ', '2024-01-15'],
  ])('parses %j', (input, expected) => {
    expect(parseFlexibleDate(input)).toBe(expected);
  });

  it('reads a Date cell by its UTC calendar day', () => {
    expect(parseFlexibleDate(new Date(Date.UTC(2024, 0, 15)))).toBe('2024-01-15');
  });

  it.each([
    '31/02/2024',
    '2024-13-01',
    '',
    'abc',
    '1900-01-01',
    '2024-1-5x',
    null,
    undefined,
    45306,
  ])('rejects %j', (input) => {
    expect(parseFlexibleDate(input)).toBeNull();
  });

  it('rejects an invalid Date object', () => {
    expect(parseFlexibleDate(new Date('nope'))).toBeNull();
  });
});

describe('formatThaiDate', () => {
  it('formats in the Buddhist calendar as dd/MM/yyyy', () => {
    expect(formatThaiDate('2024-01-15')).toBe('15/01/2567');
    expect(formatThaiDate(toDateOnly('2024-12-31'))).toBe('31/12/2567');
  });

  it('shows a dash for empty values', () => {
    expect(formatThaiDate(null)).toBe('—');
    expect(formatThaiDate(undefined)).toBe('—');
  });
});

describe('date-only round trip', () => {
  it('keeps the calendar day', () => {
    expect(fromDateOnly(toDateOnly('2024-02-29'))).toBe('2024-02-29');
  });
});

describe('bangkokDateOf', () => {
  it('uses the Asia/Bangkok calendar day of an instant', async () => {
    const { bangkokDateOf } = await import('@/lib/dates');
    expect(bangkokDateOf(new Date('2024-01-14T18:30:00Z'))).toBe('2024-01-15');
    expect(bangkokDateOf(new Date('2024-01-14T16:59:59Z'))).toBe('2024-01-14');
  });
});
