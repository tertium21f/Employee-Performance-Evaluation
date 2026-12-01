import { describe, expect, it } from 'vitest';
import { diffValues } from '@/modules/audit/diff';

describe('diffValues', () => {
  it('lists changed leaves by path', () => {
    expect(diffValues({ a: 1, b: { c: 2 } }, { a: 1, b: { c: 3 }, d: true })).toEqual([
      { path: 'b.c', before: 2, after: 3 },
      { path: 'd', before: undefined, after: true },
    ]);
  });
  it('treats a missing side as all-new', () => {
    expect(diffValues(null, { x: 1 })).toEqual([{ path: 'x', before: undefined, after: 1 }]);
    expect(diffValues({ x: 1 }, undefined)).toEqual([{ path: 'x', before: 1, after: undefined }]);
  });
  it('walks arrays by index', () => {
    expect(diffValues({ r: ['A'] }, { r: ['A', 'B'] })).toEqual([
      { path: 'r[1]', before: undefined, after: 'B' },
    ]);
  });
  it('is empty when nothing changed, and compares scalars directly', () => {
    expect(diffValues({ a: { b: [1, 2] } }, { a: { b: [1, 2] } })).toEqual([]);
    expect(diffValues('x', 'y')).toEqual([{ path: '', before: 'x', after: 'y' }]);
  });
});
