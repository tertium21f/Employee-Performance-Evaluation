import { describe, expect, it } from 'vitest';
import { assertTestDatabaseUrl } from '../../scripts/assert-test-db';

describe('assertTestDatabaseUrl', () => {
  it('accepts a database whose name ends with _test', () => {
    const url = 'postgresql://u:p@localhost:5432/epe_test';
    expect(assertTestDatabaseUrl(url)).toBe(url);
  });

  it.each([
    'postgresql://u:p@localhost:5432/epe_dev',
    'postgresql://u:p@localhost:5432/epe',
    'postgresql://u:p@localhost:5432/test_epe',
  ])('refuses %s', (url) => {
    expect(() => assertTestDatabaseUrl(url)).toThrow(/must end with _test/);
  });

  it('refuses when unset', () => {
    expect(() => assertTestDatabaseUrl(undefined)).toThrow(/not set/);
  });
});
