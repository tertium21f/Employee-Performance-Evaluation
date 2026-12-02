import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { getSettingsView, updateSettings } from '@/modules/settings/admin';
import { makeActor, testDb } from '../helpers';

const getSessionUser = vi.fn<() => Promise<AuthContext | null>>();
vi.mock('@/modules/auth/session', () => ({ getSessionUser: () => getSessionUser() }));
vi.mock('@/lib/db', async () => {
  const { createPrismaClient } = await import('@/lib/prisma-client');
  return { prisma: createPrismaClient(process.env.DATABASE_URL) };
});
const settingsRoute = await import('@/app/api/v1/settings/route');
const logoRoute = await import('@/app/api/v1/settings/logo/route');

const APP = 'http://localhost:3000';
const db = testDb();
const none = { params: Promise.resolve({}) };
let admin: AuthContext;
let hr: AuthContext;
const KEYS = ['scoring.decimalPrecision', 'company.name', 'auth.passwordMinLength'];

const put = (body: unknown) =>
  settingsRoute.PUT(
    new Request(`${APP}/api/v1/settings`, {
      method: 'PUT',
      headers: { origin: APP },
      body: JSON.stringify(body),
    }),
    none,
  );
const upload = (bytes: Uint8Array, type = 'image/png') => {
  const form = new FormData();
  form.set('file', new File([Buffer.from(bytes)], 'logo', { type }));
  return logoRoute.POST(
    new Request(`${APP}/api/v1/settings/logo`, {
      method: 'POST',
      headers: { origin: APP },
      body: form,
    }),
    none,
  );
};

beforeAll(async () => {
  admin = { ...(await makeActor(db, [])), permissions: new Set(['system.all']) };
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
});
beforeEach(async () => {
  process.env.APP_URL = APP;
  await db.systemSetting.deleteMany({ where: { key: { in: [...KEYS, 'company.logoPath'] } } });
});
afterAll(async () => {
  await db.systemSetting.deleteMany({ where: { key: { in: [...KEYS, 'company.logoPath'] } } });
  await db.$disconnect();
});

describe('settings administration', () => {
  it('reads defaults with version 0', async () => {
    const v = await getSettingsView(db);
    expect(v.values['scoring.decimalPrecision']).toBe(2);
    expect(v.versions['scoring.decimalPrecision'] ?? 0).toBe(0);
  });

  it('updates keys, bumps versions and audits only what changed', async () => {
    const v = await updateSettings(db, admin, {
      values: { 'scoring.decimalPrecision': 3, 'company.name': 'ABC Pharma' },
      versions: { 'scoring.decimalPrecision': 0, 'company.name': 0 },
    });
    expect(v.values['scoring.decimalPrecision']).toBe(3);
    expect(v.versions['company.name']).toBe(1);
    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: 'SETTINGS_UPDATE', userId: admin.userId },
      orderBy: { id: 'desc' },
    });
    expect(audit.newValue).toEqual({ 'scoring.decimalPrecision': 3, 'company.name': 'ABC Pharma' });
    expect(audit.previousValue).toEqual({
      'scoring.decimalPrecision': 2,
      'company.name': 'บริษัทของคุณ',
    });
  });

  it('is all-or-nothing on a stale version (Review Focus 4)', async () => {
    await updateSettings(db, admin, {
      values: { 'company.name': 'A' },
      versions: { 'company.name': 0 },
    });
    await expect(
      updateSettings(db, admin, {
        values: { 'scoring.decimalPrecision': 4, 'company.name': 'B' },
        versions: { 'scoring.decimalPrecision': 0, 'company.name': 0 },
      }),
    ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
    const v = await getSettingsView(db);
    expect(v.values['scoring.decimalPrecision']).toBe(2);
    expect(v.values['company.name']).toBe('A');
  });

  it('validates each key and refuses read-only keys (Review Focus 4)', async () => {
    getSessionUser.mockResolvedValue(admin);
    const bad = await put({ values: { 'scoring.decimalPrecision': 5 }, versions: {} });
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.details['scoring.decimalPrecision']).toBeDefined();
    expect((await put({ values: { 'auth.passwordMinLength': 8 }, versions: {} })).status).toBe(400);
    const tz = await put({ values: { 'locale.timezone': 'UTC' }, versions: {} });
    expect(tz.status).toBe(400);
    expect((await tz.json()).error.details['locale.timezone']).toBeDefined();

    getSessionUser.mockResolvedValue(hr);
    expect((await put({ values: { 'company.name': 'X' }, versions: {} })).status).toBe(403);
    expect((await settingsRoute.GET(new Request(`${APP}/x`), none)).status).toBe(403);
  });

  it('stores, serves and removes the company logo', async () => {
    getSessionUser.mockResolvedValue(admin);
    const png = new Uint8Array(
      await sharp({ create: { width: 2, height: 1, channels: 3, background: '#0d9488' } })
        .png()
        .toBuffer(),
    );
    expect((await upload(png)).status).toBe(204);
    const logoAudit = await db.auditLog.findFirstOrThrow({
      where: { action: 'SETTINGS_LOGO_UPDATE', userId: admin.userId },
      orderBy: { id: 'desc' },
    });
    expect(logoAudit.newValue).toMatchObject({
      path: expect.stringMatching(/^branding\/.+\.webp$/),
    });
    const got = await logoRoute.GET(new Request(`${APP}/x`), none);
    expect(got.status).toBe(200);
    expect(got.headers.get('content-type')).toBe('image/webp');
    expect((await upload(new TextEncoder().encode('not an image'), 'text/plain')).status).toBe(400);
    expect((await upload(new Uint8Array(2 * 1024 * 1024 + 10))).status).toBe(400);

    getSessionUser.mockResolvedValue(hr);
    expect((await logoRoute.GET(new Request(`${APP}/x`), none)).status).toBe(200); // any signed-in user
    expect((await upload(png)).status).toBe(403);

    getSessionUser.mockResolvedValue(admin);
    const del = await logoRoute.DELETE(
      new Request(`${APP}/x`, { method: 'DELETE', headers: { origin: APP } }),
      none,
    );
    expect(del.status).toBe(204);
    expect((await logoRoute.GET(new Request(`${APP}/x`), none)).status).toBe(404);
  });
});
