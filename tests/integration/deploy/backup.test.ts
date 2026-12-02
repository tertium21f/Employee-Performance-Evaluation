import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readdir, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, describe, expect, it } from 'vitest';
import { backup, pgEnv } from './scripts';

const run = promisify(execFile);
const dirs: string[] = [];
async function tempDir() {
  const d = await mkdtemp(join(tmpdir(), 'epe-backup-'));
  dirs.push(d);
  return d;
}
/** a backup target the operator has marked (final review I1) */
async function targetDir() {
  const d = await tempDir();
  await writeFile(join(d, '.epe-backup-target'), '');
  return d;
}
const visible = async (d: string) => (await readdir(d)).filter((f) => !f.startsWith('.'));
const mode = async (p: string) => ((await stat(p)).mode & 0o777).toString(8);
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);

afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

describe('backup.sh', () => {
  it('writes a checksummed, private custom-format dump and an uploads archive', async () => {
    const dir = await targetDir();
    const uploads = await tempDir();
    await mkdir(join(uploads, 'employees'));
    await writeFile(join(uploads, 'employees', 'a.webp'), 'img');
    const r = await backup({
      ...pgEnv(),
      BACKUP_DIR: dir,
      UPLOAD_DIR: uploads,
      BACKUP_NOW: '20261201-020000',
    });
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain('backup ok');
    const files = (await visible(dir)).sort();
    expect(files).toEqual([
      'epe-db-20261201-020000.dump',
      'epe-db-20261201-020000.dump.sha256',
      'epe-uploads-20261201-020000.tar.gz',
      'epe-uploads-20261201-020000.tar.gz.sha256',
    ]);
    expect(await mode(join(dir, files[0]!))).toBe('600');
    expect(await mode(dir)).toBe('700');
    await run('sha256sum', ['-c', files[1]!], { cwd: dir });
    const list = await run('pg_restore', ['--list', join(dir, files[0]!)]);
    expect(list.stdout).toContain('audit_logs');
    const tar = await run('tar', ['-tzf', join(dir, files[2]!)]);
    expect(tar.stdout).toContain('employees/a.webp');
  });

  it('keeps unrelated and recent files when pruning (Review Focus 2)', async () => {
    const dir = await targetDir();
    for (const [name, age] of [
      ['epe-db-old.dump', 40],
      ['epe-db-old.dump.sha256', 40],
      ['epe-db-recent.dump', 5],
      ['notes.txt', 400],
    ] as const) {
      await writeFile(join(dir, name), 'x');
      await utimes(join(dir, name), daysAgo(age), daysAgo(age));
    }
    const r = await backup({ ...pgEnv(), BACKUP_DIR: dir, BACKUP_RETENTION_DAYS: '30' });
    expect(r.code, r.out).toBe(0);
    const files = await visible(dir);
    expect(files).not.toContain('epe-db-old.dump');
    expect(files).not.toContain('epe-db-old.dump.sha256');
    expect(files).toEqual(expect.arrayContaining(['epe-db-recent.dump', 'notes.txt']));
  });

  it('refuses unsafe settings without touching anything (Review Focus 2)', async () => {
    const dir = await targetDir();
    await writeFile(join(dir, 'epe-db-old.dump'), 'x');
    await utimes(join(dir, 'epe-db-old.dump'), daysAgo(90), daysAgo(90));
    for (const env of [
      { BACKUP_DIR: '' },
      { BACKUP_DIR: '/' },
      { BACKUP_DIR: '//' },
      { BACKUP_DIR: join(dir, 'missing') },
      { BACKUP_DIR: dir, BACKUP_RETENTION_DAYS: '0' },
      { BACKUP_DIR: dir, BACKUP_RETENTION_DAYS: 'abc' },
    ]) {
      const r = await backup({ ...pgEnv(), ...env });
      expect(r.code, JSON.stringify(env)).not.toBe(0);
    }
    expect(await visible(dir)).toEqual(['epe-db-old.dump']);
  });

  it('refuses a folder without the target marker — an unmounted NAS mount point (final review I1)', async () => {
    const dir = await tempDir();
    const r = await backup({ ...pgEnv(), BACKUP_DIR: dir, STATE_DIR: dir });
    expect(r.code).not.toBe(0);
    expect(r.out).toContain('.epe-backup-target');
    expect(await readdir(dir)).toEqual([]);
  });

  it('records success and failure for the health check (final review I6)', async () => {
    const dir = await targetDir();
    const state = await tempDir();
    expect((await backup({ ...pgEnv(), BACKUP_DIR: dir, BACKUP_STATE_DIR: state })).code).toBe(0);
    expect(await readdir(state)).toContain('last-success');
    const bad = await backup({
      ...pgEnv(),
      PGDATABASE: 'no_such_db_test',
      BACKUP_DIR: dir,
      BACKUP_STATE_DIR: state,
    });
    expect(bad.code).not.toBe(0);
    expect(await readdir(state)).toEqual(expect.arrayContaining(['last-success', 'last-failure']));
  });

  it('fails cleanly when the dump fails, leaving old backups alone', async () => {
    const dir = await targetDir();
    await writeFile(join(dir, 'epe-db-old.dump'), 'x');
    await utimes(join(dir, 'epe-db-old.dump'), daysAgo(90), daysAgo(90));
    const r = await backup({ ...pgEnv(), PGDATABASE: 'no_such_db_test', BACKUP_DIR: dir });
    expect(r.code).not.toBe(0);
    expect(await visible(dir)).toEqual(['epe-db-old.dump']);
  });
});
