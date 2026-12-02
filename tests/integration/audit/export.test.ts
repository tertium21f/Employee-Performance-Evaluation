import ExcelJS from 'exceljs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '@/modules/rbac/policy';
import { exportAuditLogs } from '@/modules/audit/export';
import { ctxFor, makeActor, testDb, uniqueCode } from '../helpers';

const getSessionUser = vi.fn<() => Promise<AuthContext | null>>();
vi.mock('@/modules/auth/session', () => ({ getSessionUser: () => getSessionUser() }));
vi.mock('@/lib/db', async () => {
  const { createPrismaClient } = await import('@/lib/prisma-client');
  return { prisma: createPrismaClient(process.env.DATABASE_URL) };
});
const route = await import('@/app/api/v1/audit-logs/export.xlsx/route');

const APP = 'http://localhost:3000';
const db = testDb();
const none = { params: Promise.resolve({}) };
let admin: AuthContext;
let mod: string;

async function sheetOf(bytes: ArrayBuffer | Uint8Array) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes as ArrayBuffer);
  return wb.worksheets[0]!;
}

beforeAll(async () => {
  admin = { ...(await makeActor(db, [])), permissions: new Set(['system.all']) };
  mod = uniqueCode('exp').toLowerCase();
  await db.auditLog.createMany({
    data: [
      {
        userId: admin.userId,
        action: 'A_ONE',
        module: mod,
        recordId: '1',
        newValue: { big: 'x'.repeat(40_000) },
      },
      { userId: admin.userId, action: 'A_TWO', module: mod, recordId: '2' },
    ],
  });
});
beforeEach(() => {
  process.env.APP_URL = APP;
});
afterAll(async () => {
  await db.$disconnect();
});

describe('audit export', () => {
  it('exports filtered rows as xlsx and audits itself', async () => {
    getSessionUser.mockResolvedValue(admin);
    const res = await route.GET(
      new Request(`${APP}/api/v1/audit-logs/export.xlsx?module=${mod}`),
      none,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toMatch(
      /^attachment; filename="audit-log-\d{8}\.xlsx"$/,
    );
    const ws = await sheetOf(await res.arrayBuffer());
    expect(ws.actualRowCount).toBe(3);
    const cells = ws.getSheetValues().flat().map(String);
    expect(cells).toContain('A_ONE');
    const longest = Math.max(...cells.map((c) => c.length));
    expect(longest).toBeLessThanOrEqual(32_000);
    expect(cells.some((c) => c.endsWith('…'))).toBe(true);

    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: 'AUDIT_EXPORT', userId: admin.userId },
      orderBy: { id: 'desc' },
    });
    expect(audit.newValue).toMatchObject({
      rowCount: 2,
      filters: expect.objectContaining({ module: mod }),
    });
  });

  it('names the filtered user in the conditions sheet, not their id (M12)', async () => {
    getSessionUser.mockResolvedValue(admin);
    const res = await route.GET(
      new Request(`${APP}/api/v1/audit-logs/export.xlsx?module=${mod}&userId=${admin.userId}`),
      none,
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await res.arrayBuffer()) as ArrayBuffer);
    const info = wb.getWorksheet('เงื่อนไข')!.getSheetValues().flat().map(String).join(' ');
    expect(info).toContain('Actor');
    expect(info).not.toContain(admin.userId);
  });

  it('refuses users without audit.export, and exports over the limit (Review Focus 5)', async () => {
    getSessionUser.mockResolvedValue(ctxFor(['audit.view']));
    expect((await route.GET(new Request(`${APP}/x`), none)).status).toBe(403);
    await expect(exportAuditLogs(db, admin, { module: mod }, { limit: 1 })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'ข้อมูลมากเกินไป กรุณากรองช่วงวันที่ให้แคบลง',
    });
  });
});
