import { can, type AuthContext } from '@/modules/rbac/policy';

/** Icon names are resolved to Lucide components in the (client) sidebar so this stays serializable. */
export type NavIconName =
  | 'dashboard'
  | 'employees'
  | 'departments'
  | 'positions'
  | 'categories'
  | 'questions'
  | 'templates'
  | 'periods'
  | 'assignments'
  | 'myEvaluations'
  | 'reviews'
  | 'history'
  | 'reportSummary'
  | 'reportDepartment'
  | 'reportProgress'
  | 'reportGrades'
  | 'users'
  | 'roles'
  | 'settings'
  | 'audit';

export interface NavItem {
  title: string;
  href: string;
  icon: NavIconName;
  permission: string;
}

export interface NavSection {
  /** null = top-level items shown without a group label */
  title: string | null;
  items: NavItem[];
}

/** Requirements §9 Sidebar Menu. */
export const NAV_SECTIONS: NavSection[] = [
  {
    title: null,
    items: [
      { title: 'Dashboard', href: '/dashboard', icon: 'dashboard', permission: 'dashboard.view' },
    ],
  },
  {
    title: 'Organization',
    items: [
      { title: 'Employees', href: '/employees', icon: 'employees', permission: 'employee.view' },
      {
        title: 'Departments',
        href: '/departments',
        icon: 'departments',
        permission: 'department.view',
      },
      { title: 'Positions', href: '/positions', icon: 'positions', permission: 'position.view' },
    ],
  },
  {
    title: 'Evaluation Setup',
    items: [
      {
        title: 'Question Categories',
        href: '/question-categories',
        icon: 'categories',
        permission: 'question_category.view',
      },
      {
        title: 'Question Bank',
        href: '/questions',
        icon: 'questions',
        permission: 'question.view',
      },
      {
        title: 'Evaluation Templates',
        href: '/templates',
        icon: 'templates',
        permission: 'template.view',
      },
      { title: 'Evaluation Periods', href: '/periods', icon: 'periods', permission: 'period.view' },
      {
        title: 'Evaluation Assignments',
        href: '/assignments',
        icon: 'assignments',
        permission: 'assignment.view',
      },
    ],
  },
  {
    title: 'Performance Evaluation',
    items: [
      {
        title: 'My Evaluations',
        href: '/my-evaluations',
        icon: 'myEvaluations',
        permission: 'evaluation.edit',
      },
      {
        title: 'Review & Approval',
        href: '/reviews',
        icon: 'reviews',
        permission: 'evaluation.approve',
      },
      {
        title: 'Evaluation History',
        href: '/history',
        icon: 'history',
        permission: 'evaluation.view',
      },
    ],
  },
  {
    title: 'Reports',
    items: [
      {
        title: 'Performance Summary',
        href: '/reports/summary',
        icon: 'reportSummary',
        permission: 'report.view',
      },
      {
        title: 'Department Report',
        href: '/reports/department',
        icon: 'reportDepartment',
        permission: 'report.view',
      },
      {
        title: 'Evaluation Progress',
        href: '/reports/progress',
        icon: 'reportProgress',
        permission: 'report.view',
      },
      {
        title: 'Grade Distribution',
        href: '/reports/grades',
        icon: 'reportGrades',
        permission: 'report.view',
      },
    ],
  },
  {
    title: 'Administration',
    items: [
      { title: 'Users', href: '/admin/users', icon: 'users', permission: 'user.view' },
      {
        title: 'Roles & Permissions',
        href: '/admin/roles',
        icon: 'roles',
        permission: 'role.view',
      },
      {
        title: 'System Settings',
        href: '/admin/settings',
        icon: 'settings',
        permission: 'settings.view',
      },
      { title: 'Audit Logs', href: '/admin/audit-logs', icon: 'audit', permission: 'audit.view' },
    ],
  },
];

/** Menu filtering is UX only — every route checks permissions again on the server. */
export function visibleNav(ctx: Pick<AuthContext, 'permissions'>): NavSection[] {
  return NAV_SECTIONS.map((s) => ({
    ...s,
    items: s.items.filter((i) => can(ctx, i.permission)),
  })).filter((s) => s.items.length > 0);
}

export interface Crumb {
  title: string;
  href?: string;
}

export function breadcrumbFor(pathname: string): Crumb[] {
  let best: { section: NavSection; item: NavItem } | null = null;
  for (const section of NAV_SECTIONS) {
    for (const item of section.items) {
      const matches = pathname === item.href || pathname.startsWith(`${item.href}/`);
      if (matches && (!best || item.href.length > best.item.href.length)) best = { section, item };
    }
  }
  if (!best) return [];
  const trail: Crumb[] = best.section.title ? [{ title: best.section.title }] : [];
  return [...trail, { title: best.item.title, href: best.item.href }];
}
