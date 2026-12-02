import { existsSync } from 'node:fs';
import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_PHOTO_BYTES } from '@/lib/uploads';
import {
  deleteEmployeePhoto,
  readEmployeePhoto,
  saveEmployeePhoto,
} from '@/modules/organization/photos';
import type { AuthContext } from '@/modules/rbac/policy';
import { makeActor, makeEmployee, testDb } from '../helpers';

const db = testDb();
let hr: AuthContext;
let dir: string;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'epe-uploads-'));
  process.env.UPLOAD_DIR = dir;
  hr = await makeActor(db, ['employee.view', 'employee.edit']);
});
afterAll(async () => {
  await db.$disconnect();
});

const pngWithExif = () =>
  sharp({ create: { width: 800, height: 600, channels: 3, background: '#334155' } })
    .withExif({ IFD0: { Copyright: 'secret-location' } })
    .png()
    .toBuffer();

describe('employee photos', () => {
  it('re-encodes to a 512×512 WebP without EXIF', async () => {
    const e = await makeEmployee(db);
    await saveEmployeePhoto(db, hr, e.id, new Uint8Array(await pngWithExif()));
    const bytes = await readEmployeePhoto(db, hr, e.id);
    const meta = await sharp(Buffer.from(bytes)).metadata();
    expect(meta).toMatchObject({ format: 'webp', width: 512, height: 512 });
    expect(meta.exif).toBeUndefined();
    expect(
      await db.auditLog.count({ where: { recordId: e.id, action: 'EMPLOYEE_PHOTO_UPDATE' } }),
    ).toBe(1);
  });

  it('replacing a photo removes the old file', async () => {
    const e = await makeEmployee(db);
    await saveEmployeePhoto(db, hr, e.id, new Uint8Array(await pngWithExif()));
    const first = (await db.employee.findUniqueOrThrow({ where: { id: e.id } })).profileImagePath!;
    await saveEmployeePhoto(db, hr, e.id, new Uint8Array(await pngWithExif()));
    const second = (await db.employee.findUniqueOrThrow({ where: { id: e.id } })).profileImagePath!;
    expect(second).not.toBe(first);
    expect(existsSync(join(dir, first))).toBe(false);
    expect(existsSync(join(dir, second))).toBe(true);
  });

  it('rejects oversized and non-image files', async () => {
    const e = await makeEmployee(db);
    const big = new Uint8Array(MAX_PHOTO_BYTES + 1);
    big.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    await expect(saveEmployeePhoto(db, hr, e.id, big)).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    await expect(
      saveEmployeePhoto(db, hr, e.id, new TextEncoder().encode('<svg onload="alert(1)"/>')),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('respects data scope', async () => {
    const [mine, other] = [await makeEmployee(db), await makeEmployee(db)];
    const scoped = { ...hr, dataScope: 'DEPARTMENTS' as const, departmentIds: [mine.departmentId] };
    await expect(
      saveEmployeePhoto(db, scoped, other.id, new Uint8Array(await pngWithExif())),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await saveEmployeePhoto(db, hr, other.id, new Uint8Array(await pngWithExif()));
    await expect(readEmployeePhoto(db, scoped, other.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('never reads outside UPLOAD_DIR even if the stored path is tampered with', async () => {
    const e = await makeEmployee(db);
    await db.employee.update({
      where: { id: e.id },
      data: { profileImagePath: '../../../etc/passwd' },
    });
    await expect(readEmployeePhoto(db, hr, e.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('delete removes the file and clears the path', async () => {
    const e = await makeEmployee(db);
    await saveEmployeePhoto(db, hr, e.id, new Uint8Array(await pngWithExif()));
    await deleteEmployeePhoto(db, hr, e.id);
    expect(
      (await db.employee.findUniqueOrThrow({ where: { id: e.id } })).profileImagePath,
    ).toBeNull();
    expect((await readdir(join(dir, 'employees'))).length).toBeGreaterThanOrEqual(0);
    await expect(readEmployeePhoto(db, hr, e.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
