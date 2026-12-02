import ExcelJS from 'exceljs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { ctxFor, ensureRoles, makeActor, testDb } from '../helpers';
import { fillAndSubmit, makeOpenWorld } from '../evaluations/world';

const getSessionUser = vi.fn<() => Promise<AuthContext | null>>();
vi.mock('@/modules/auth/session', () => ({ getSessionUser: () => getSessionUser() }));
vi.mock('@/lib/db', async () => {
  const { createPrismaClient } = await import('@/lib/prisma-client');
  return { prisma: createPrismaClient(process.env.DATABASE_URL) };
});
const route = await import('@/app/api/v1/reports/[type]/export.xlsx/route');

const APP = 'http://localhost:3000';
const db = testDb();
let hr: AuthContext;
const exportOf = (type: string, qs: string) =>
  route.GET(new Request(`${APP}/api/v1/reports/${type}/export.xlsx?${qs}`), {
    params: Promise.resolve({ type }),
  });
async function sheetOf(res: Response) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await res.arrayBuffer()) as ArrayBuffer);
  return wb.worksheets[0]!;
}

beforeAll(async () => {
  await ensureRoles(db);
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
});
beforeEach(() => {
  process.env.APP_URL = APP;
});
afterAll(async () => {
  await db.$disconnect();
});

describe('report export', () => {
  it('streams every filtered row as xlsx and audits the export', async () => {
    const w = await makeOpenWorld(db, hr, { subordinates: 3 });
    await fillAndSubmit(db, w, w.evaluationOf(w.staff[0]!.id));
    getSessionUser.mockResolvedValue(hr);
    const res = await exportOf('employee', `periodId=${w.periodId}&pageSize=1&page=2`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('spreadsheetml');
    expect(res.headers.get('content-disposition')).toMatch(
      /^attachment; filename="report-employee-\d{8}\.xlsx"$/,
    );
    const ws = await sheetOf(res);
    expect(ws.actualRowCount).toBe(1 + 3); // header + every row, not one page

    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: 'REPORT_EXPORT', userId: hr.userId },
      orderBy: { createdAt: 'desc' },
    });
    expect(audit.newValue).toMatchObject({
      type: 'employee',
      rowCount: 3,
      filters: expect.objectContaining({ periodId: w.periodId }),
    });
  });

  it('needs report.export and keeps department scope (Review Focus 1)', async () => {
    const w = await makeOpenWorld(db, hr);
    getSessionUser.mockResolvedValue(ctxFor(['report.view'], { userId: hr.userId }));
    expect((await exportOf('employee', `periodId=${w.periodId}`)).status).toBe(403);

    getSessionUser.mockResolvedValue(
      ctxFor(['report.view', 'report.export'], {
        userId: hr.userId,
        dataScope: 'DEPARTMENTS',
        departmentIds: [],
      }),
    );
    const res = await exportOf('employee', `periodId=${w.periodId}`);
    expect(res.status).toBe(200);
    expect((await sheetOf(res)).actualRowCount).toBe(1);

    getSessionUser.mockResolvedValue(hr);
    expect((await exportOf('nope', '')).status).toBe(404);
  });
});
