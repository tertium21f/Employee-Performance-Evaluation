export interface PermissionDef {
  code: string;
  module: string;
  action: string;
  descriptionTh: string;
}

const MODULE_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  employee: 'พนักงาน',
  department: 'แผนก',
  position: 'ตำแหน่ง',
  question_category: 'หมวดหมู่คำถาม',
  question: 'คลังคำถาม',
  template: 'แบบประเมิน',
  grading: 'เกณฑ์เกรด',
  period: 'รอบการประเมิน',
  assignment: 'การมอบหมายผู้ประเมิน',
  evaluation: 'ผลการประเมิน',
  report: 'รายงาน',
  user: 'ผู้ใช้งาน',
  role: 'บทบาทและสิทธิ์',
  settings: 'ตั้งค่าระบบ',
  audit: 'Audit Log',
  system: 'ระบบ',
};

const ACTION_LABELS: Record<string, string> = {
  view: 'ดู',
  create: 'สร้าง',
  edit: 'แก้ไข',
  delete: 'ลบ/ปิดใช้งาน',
  submit: 'ส่งผล',
  approve: 'อนุมัติ/ส่งกลับ',
  export: 'Export',
  import: 'Import',
  publish: 'เผยแพร่',
  reopen: 'เปิดผลที่อนุมัติแล้วเพื่อแก้ไข',
  manage: 'จัดการ',
  all: 'สิทธิ์ทั้งหมด',
};

const CATALOG: Record<string, string[]> = {
  dashboard: ['view'],
  employee: ['view', 'create', 'edit', 'delete', 'import', 'export'],
  department: ['view', 'create', 'edit', 'delete'],
  position: ['view', 'create', 'edit', 'delete'],
  question_category: ['view', 'create', 'edit', 'delete'],
  question: ['view', 'create', 'edit', 'delete'],
  template: ['view', 'create', 'edit', 'delete', 'publish'],
  grading: ['view', 'manage'],
  period: ['view', 'create', 'edit', 'delete', 'manage'],
  assignment: ['view', 'create', 'edit', 'manage'],
  evaluation: ['view', 'edit', 'submit', 'approve', 'reopen', 'export'],
  report: ['view', 'export'],
  user: ['view', 'create', 'edit', 'delete'],
  role: ['view', 'manage'],
  settings: ['view', 'edit'],
  audit: ['view', 'export'],
  system: ['all'],
};

export const PERMISSIONS: readonly PermissionDef[] = Object.entries(CATALOG).flatMap(
  ([module, actions]) =>
    actions.map((action) => ({
      code: `${module}.${action}`,
      module,
      action,
      descriptionTh: `${ACTION_LABELS[action] ?? action} ${MODULE_LABELS[module] ?? module}`,
    })),
);

const all = (module: string) => (CATALOG[module] ?? []).map((a) => `${module}.${a}`);

export interface RoleDef {
  code: string;
  name: string;
  permissions: string[];
}

/** Seeded once; Super Admin may change them afterwards (Design §6.1). */
export const DEFAULT_ROLES: readonly RoleDef[] = [
  { code: 'SUPER_ADMIN', name: 'Super Admin', permissions: ['system.all'] },
  {
    code: 'HR_ADMIN',
    name: 'Admin / HR',
    permissions: [
      'dashboard.view',
      ...all('employee'),
      ...all('department'),
      ...all('position'),
      ...all('question_category'),
      ...all('question'),
      ...all('template'),
      'grading.view',
      ...all('period'),
      ...all('assignment'),
      'evaluation.view',
      'evaluation.export',
      'evaluation.reopen', // D-57: HR reopens approved results (existing installs: add in Roles)
      ...all('report'),
    ],
  },
  {
    code: 'SUPERVISOR',
    name: 'Supervisor',
    permissions: ['dashboard.view', 'evaluation.view', 'evaluation.edit', 'evaluation.submit'],
  },
  {
    code: 'APPROVER',
    name: 'Management / Approver',
    permissions: [
      'dashboard.view',
      'evaluation.view',
      'evaluation.approve',
      'evaluation.export',
      'report.view',
      'report.export',
    ],
  },
];
