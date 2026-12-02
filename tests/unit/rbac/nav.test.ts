import { describe, expect, it } from 'vitest';
import { NAV_SECTIONS, breadcrumbFor, visibleNav } from '@/components/layout/nav-config';
import { DEFAULT_ROLES, PERMISSIONS } from '@/modules/rbac/permissions';

const role = (code: string) => ({
  permissions: new Set(DEFAULT_ROLES.find((r) => r.code === code)!.permissions),
});
const hrefs = (sections: ReturnType<typeof visibleNav>) =>
  sections.flatMap((s) => s.items.map((i) => i.href));

describe('visibleNav', () => {
  it('supervisor sees only dashboard, my evaluations and history', () => {
    const nav = visibleNav(role('SUPERVISOR'));
    expect(hrefs(nav)).toEqual(['/dashboard', '/my-evaluations', '/history']);
    expect(hrefs(nav)).not.toContain('/admin/grading');
    expect(nav.map((s) => s.title)).not.toContain('Administration');
  });

  it('approver sees reviews and reports but not administration', () => {
    const items = hrefs(visibleNav(role('APPROVER')));
    expect(items).toContain('/reviews');
    expect(items).toContain('/reports');
    expect(items).not.toContain('/admin/users');
  });

  it('HR admin does not see user administration', () => {
    const items = hrefs(visibleNav(role('HR_ADMIN')));
    expect(items).toContain('/employees');
    expect(items).toContain('/templates');
    expect(items).toContain('/admin/grading');
    expect(items).not.toContain('/admin/users');
  });

  it('super admin sees every item', () => {
    const all = NAV_SECTIONS.flatMap((s) => s.items).length;
    expect(hrefs(visibleNav(role('SUPER_ADMIN')))).toHaveLength(all);
  });

  it('drops sections with no visible items', () => {
    expect(visibleNav({ permissions: new Set() })).toEqual([]);
  });

  it('every nav permission exists in the catalog', () => {
    const codes = new Set(PERMISSIONS.map((p) => p.code));
    for (const item of NAV_SECTIONS.flatMap((s) => s.items)) {
      expect(codes.has(item.permission), item.href).toBe(true);
    }
  });
});

describe('breadcrumbFor', () => {
  it('maps a nested admin path to section and item', () => {
    expect(breadcrumbFor('/admin/users/123')).toEqual([
      { title: 'Administration' },
      { title: 'Users', href: '/admin/users' },
    ]);
  });

  it('uses the longest matching prefix', () => {
    expect(breadcrumbFor('/reports/grades')).toEqual([
      { title: 'Reports' },
      { title: 'All Reports', href: '/reports' },
    ]);
  });

  it('does not match a prefix that is not a path segment', () => {
    expect(breadcrumbFor('/dashboardx')).toEqual([]);
  });

  it('returns an empty trail for unknown paths', () => {
    expect(breadcrumbFor('/nowhere')).toEqual([]);
  });
});
