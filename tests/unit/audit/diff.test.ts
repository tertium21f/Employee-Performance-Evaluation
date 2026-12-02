import { describe, expect, it } from 'vitest';
import { diffValues } from '@/modules/audit/diff';

describe('diffValues', () => {
  it('lists changed leaves by path', () => {
    expect(diffValues({ a: 1, b: { c: 2 } }, { a: 1, b: { c: 3 }, d: true }).changes).toEqual([
      { path: 'b.c', before: 2, after: 3 },
      { path: 'd', before: undefined, after: true },
    ]);
  });
  it('treats a missing side as all-new', () => {
    expect(diffValues(null, { x: 1 }).changes).toEqual([
      { path: 'x', before: undefined, after: 1 },
    ]);
    expect(diffValues({ x: 1 }, undefined).changes).toEqual([
      { path: 'x', before: 1, after: undefined },
    ]);
  });
  it('walks arrays by index', () => {
    expect(diffValues({ r: ['A'] }, { r: ['A', 'B'] }).changes).toEqual([
      { path: 'r[1]', before: undefined, after: 'B' },
    ]);
  });
  it('is empty when nothing changed, and compares scalars directly', () => {
    expect(diffValues({ a: { b: [1, 2] } }, { a: { b: [1, 2] } }).changes).toEqual([]);
    expect(diffValues('x', 'y').changes).toEqual([{ path: '', before: 'x', after: 'y' }]);
  });
  it('caps long lists and reports how many there were (M12)', () => {
    const big = Object.fromEntries(
      Array.from({ length: 300 }, (_, i) => [`k${String(i).padStart(3, '0')}`, i]),
    );
    const r = diffValues(null, big);
    expect(r.changes).toHaveLength(200);
    expect(r.truncated).toBe(300);
    expect(diffValues({ a: 1 }, { a: 2 }).truncated).toBe(0);
  });
  it('treats an array replaced by an object as one change', () => {
    expect(diffValues({ a: [1] }, { a: { x: 1 } }).changes).toEqual([
      { path: 'a', before: [1], after: { x: 1 } },
    ]);
  });
});
