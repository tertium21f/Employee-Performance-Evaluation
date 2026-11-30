import type { DbClient } from '@/lib/prisma-client';
import { SETTINGS_DEFAULTS, SETTINGS_SCHEMAS, type SettingKey, type SettingValue } from './schemas';

/** Reads a setting; a missing or malformed stored value falls back to the default. */
export async function getSetting<K extends SettingKey>(
  db: DbClient,
  key: K,
): Promise<SettingValue<K>> {
  const row = await db.systemSetting.findUnique({ where: { key } });
  if (row) {
    const parsed = SETTINGS_SCHEMAS[key].safeParse(row.value);
    if (parsed.success) return parsed.data as SettingValue<K>;
  }
  return SETTINGS_DEFAULTS[key];
}
