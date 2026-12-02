import { describe, expect, it } from 'vitest';
import { assertCan, can, canAny } from '@/modules/rbac/policy';

const ctx = (...p: string[]) => ({ permissions: new Set(p) });

describe('policy', () => {
  it('system.all grants every permission', () => {
    expect(can(ctx('system.all'), 'user.delete')).toBe(true);
    expect(canAny(ctx('system.all'), ['anything.at_all'])).toBe(true);
  });

  it('grants only listed permissions', () => {
    expect(can(ctx('user.view'), 'user.view')).toBe(true);
    expect(can(ctx('user.view'), 'user.edit')).toBe(false);
  });

  it('canAny is true when one matches and false for none or an empty list', () => {
    expect(canAny(ctx('a.view'), ['b.view', 'a.view'])).toBe(true);
    expect(canAny(ctx('a.view'), ['b.view'])).toBe(false);
    expect(canAny(ctx('a.view'), [])).toBe(false);
  });

  it('assertCan throws FORBIDDEN', () => {
    expect(() => assertCan(ctx(), 'user.view')).toThrow(
      expect.objectContaining({ code: 'FORBIDDEN' }),
    );
    expect(() => assertCan(ctx('user.view'), 'user.view')).not.toThrow();
  });
});
