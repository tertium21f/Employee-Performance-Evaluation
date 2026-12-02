import sharp from 'sharp';
import { z } from 'zod';
import { Prisma } from '@/generated/prisma/client';
import { AppError, parseInput } from '@/lib/errors';
import type { DbClient } from '@/lib/prisma-client';
import {
  detectImageKind,
  MAX_PHOTO_BYTES,
  readUpload,
  removeUpload,
  writeUpload,
} from '@/lib/uploads';
import { writeAudit } from '@/modules/audit/service';
import type { AuthContext } from '@/modules/rbac/policy';
import { SETTINGS_DEFAULTS, SETTINGS_SCHEMAS, type SettingKey, type SettingValue } from './schemas';
import { getSetting } from './service';

const ALL_KEYS = Object.keys(SETTINGS_SCHEMAS) as SettingKey[];
/**
 * Timezone and date format are fixed in v1 (D-68); the logo has its own endpoint; there is one
 * grading scale (DEFAULT), managed on the grading page.
 */
const READ_ONLY: SettingKey[] = [
  'locale.timezone',
  'locale.dateFormat',
  'company.logoPath',
  'scoring.defaultGradingScaleCode',
];
export const EDITABLE_KEYS: readonly SettingKey[] = ALL_KEYS.filter((k) => !READ_ONLY.includes(k));

type Values = { [K in SettingKey]: SettingValue<K> };
export interface SettingsView {
  values: Values;
  versions: Partial<Record<SettingKey, number>>;
  editable: readonly SettingKey[];
}

export async function getSettingsView(db: DbClient): Promise<SettingsView> {
  const rows = await db.systemSetting.findMany({ where: { key: { in: ALL_KEYS } } });
  const values = { ...SETTINGS_DEFAULTS } as Record<SettingKey, unknown>;
  const versions: Partial<Record<SettingKey, number>> = {};
  for (const r of rows) {
    const key = r.key as SettingKey;
    const parsed = SETTINGS_SCHEMAS[key].safeParse(r.value);
    if (parsed.success) values[key] = parsed.data;
    versions[key] = r.version;
  }
  return { values: values as Values, versions, editable: EDITABLE_KEYS };
}

export const settingsUpdateInput = z.object({
  values: z.record(z.string(), z.unknown()),
  versions: z.record(z.string(), z.number().int().min(0)).default({}),
});

function validateValues(values: Record<string, unknown>): Partial<Values> {
  const details: Record<string, string[]> = {};
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    if (!(EDITABLE_KEYS as readonly string[]).includes(key)) {
      details[key] = ['ค่านี้แก้ไขจากหน้าตั้งค่าไม่ได้'];
      continue;
    }
    const parsed = SETTINGS_SCHEMAS[key as SettingKey].safeParse(value);
    if (parsed.success) out[key] = parsed.data;
    else details[key] = parsed.error.issues.map((i) => i.message);
  }
  if (Object.keys(details).length) throw new AppError('VALIDATION', undefined, details);
  if (Object.keys(out).length === 0)
    throw new AppError('VALIDATION', 'ไม่มีค่าที่เปลี่ยน', { values: ['ไม่มีค่าที่เปลี่ยน'] });
  return out as Partial<Values>;
}

/** All keys or none: one stale version fails the whole save (Review Focus 4). */
export async function updateSettings(
  db: DbClient,
  ctx: AuthContext,
  raw: unknown,
): Promise<SettingsView> {
  const input = parseInput(settingsUpdateInput, raw);
  const values = validateValues(input.values);
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('system_settings'))`;
    const previous: Record<string, unknown> = {};
    const next: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(values) as [SettingKey, unknown][]) {
      const expected = input.versions[key] ?? 0;
      const row = await tx.systemSetting.findUnique({ where: { key } });
      if ((row?.version ?? 0) !== expected) throw new AppError('VERSION_CONFLICT');
      const before = await getSetting(tx as unknown as DbClient, key);
      const json = value as Prisma.InputJsonValue;
      if (row) {
        await tx.systemSetting.update({
          where: { key },
          data: { value: json, version: { increment: 1 }, updatedById: ctx.userId },
        });
      } else {
        await tx.systemSetting.create({ data: { key, value: json, updatedById: ctx.userId } });
      }
      if (JSON.stringify(before) !== JSON.stringify(value)) {
        previous[key] = before;
        next[key] = value;
      }
    }
    if (Object.keys(next).length) {
      await writeAudit(tx, {
        userId: ctx.userId,
        action: 'SETTINGS_UPDATE',
        module: 'settings',
        recordId: Object.keys(next).join(','),
        previousValue: previous,
        newValue: next,
      });
    }
  });
  return getSettingsView(db);
}

const LOGO_WIDTH = 512;

async function setLogoPath(db: DbClient, ctx: AuthContext, path: string | null, action: string) {
  let previous: string | null = null;
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('system_settings'))`;
    const row = await tx.systemSetting.findUnique({ where: { key: 'company.logoPath' } });
    previous = typeof row?.value === 'string' ? row.value : null;
    await tx.systemSetting.upsert({
      where: { key: 'company.logoPath' },
      create: { key: 'company.logoPath', value: path ?? Prisma.JsonNull, updatedById: ctx.userId },
      update: {
        value: path ?? Prisma.JsonNull,
        version: { increment: 1 },
        updatedById: ctx.userId,
      },
    });
    await writeAudit(tx, {
      userId: ctx.userId,
      action,
      module: 'settings',
      recordId: 'company.logoPath',
      previousValue: { path: previous },
      newValue: { path },
    });
  });
  await removeUpload(previous);
}

/** Company logo: validated by magic bytes, ≤ 2 MB, re-encoded to WebP (≤ 512 px wide, no metadata). */
export async function saveLogo(db: DbClient, ctx: AuthContext, bytes: Uint8Array): Promise<void> {
  if (bytes.byteLength > MAX_PHOTO_BYTES)
    throw new AppError('VALIDATION', 'ไฟล์รูปต้องมีขนาดไม่เกิน 2 MB');
  if (!detectImageKind(bytes)) throw new AppError('VALIDATION', 'รองรับเฉพาะไฟล์ JPEG, PNG หรือ WebP');
  let webp: Buffer;
  try {
    webp = await sharp(Buffer.from(bytes), { limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width: LOGO_WIDTH, withoutEnlargement: true })
      .webp({ quality: 90 })
      .toBuffer();
  } catch {
    throw new AppError('VALIDATION', 'ไม่สามารถอ่านไฟล์รูปได้');
  }
  const path = await writeUpload('branding', 'webp', new Uint8Array(webp));
  try {
    await setLogoPath(db, ctx, path, 'SETTINGS_LOGO_UPDATE');
  } catch (e) {
    await removeUpload(path);
    throw e;
  }
}

export const removeLogo = (db: DbClient, ctx: AuthContext) =>
  setLogoPath(db, ctx, null, 'SETTINGS_LOGO_DELETE');

export async function readLogo(db: DbClient): Promise<Uint8Array | null> {
  const path = await getSetting(db, 'company.logoPath');
  return path ? readUpload(path) : null;
}
