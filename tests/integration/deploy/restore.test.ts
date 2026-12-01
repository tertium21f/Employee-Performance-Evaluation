import { spawn } from 'node:child_process';
import { appendFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { backup, pgEnv } from './scripts';

const RESTORE = resolve('deploy/restore/restore.sh');
const suffix = Math.random().toString(36).slice(2, 8);
const target = (n: string) => `epe_restore_${suffix}_${n}_test`;
const created: string[] = [];
const dirs: string[] = [];
let dump = '';
let uploadsArchive = '';

function restore(args: string[], stdin = '') {
  return new Promise<{ code: number; out: string }>((done) => {
    const p = spawn('bash', [RESTORE, ...args], {
      env: { PATH: process.env.PATH, ...pgEnv() } as unknown as NodeJS.ProcessEnv,
    });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.stdin.end(stdin);
    p.on('close', (code) => done({ code: code ?? 1, out }));
  });
}
async function admin<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const c = new Client({
    connectionString: process.env.DATABASE_URL!.replace(/\/[^/]+$/, '/postgres'),
  });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}
const exists = (db: string) =>
  admin(
    async (c) =>
      (await c.query('SELECT 1 FROM pg_database WHERE datname = $1', [db])).rowCount === 1,
  );
async function count(db: string, table: string) {
  const c = new Client({
    connectionString: process.env.DATABASE_URL!.replace(/\/[^/]+$/, `/${db}`),
  });
  await c.connect();
  try {
    return Number((await c.query(`SELECT count(*) FROM ${table}`)).rows[0].count);
  } finally {
    await c.end();
  }
}

beforeAll(async () => {
  const dir = await mkdtemp(join(tmpdir(), 'epe-restore-'));
  const uploads = await mkdtemp(join(tmpdir(), 'epe-uploads-'));
  dirs.push(dir, uploads);
  await writeFile(join(uploads, 'logo.webp'), 'img');
  await writeFile(join(dir, '.epe-backup-target'), '');
  const r = await backup({
    ...pgEnv(),
    BACKUP_DIR: dir,
    UPLOAD_DIR: uploads,
    BACKUP_NOW: '20261201-030000',
  });
  expect(r.code, r.out).toBe(0);
  dump = join(dir, 'epe-db-20261201-030000.dump');
  uploadsArchive = join(dir, 'epe-uploads-20261201-030000.tar.gz');
});
afterAll(async () => {
  await admin(async (c) => {
    for (const db of created) await c.query(`DROP DATABASE IF EXISTS "${db}"`);
  });
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

describe('restore.sh', () => {
  it('restores into a new database and prints row counts', async () => {
    const db = target('ok');
    created.push(db);
    const r = await restore([dump, db, '--confirm', db]);
    expect(r.code, r.out).toBe(0);
    const source = pgEnv().PGDATABASE!;
    for (const t of ['users', 'employees', 'audit_logs']) {
      expect(await count(db, t)).toBe(await count(source, t));
    }
    expect(r.out).toMatch(/users\s+\d+/);
  });

  it('accepts the database name typed at the prompt', async () => {
    const db = target('typed');
    created.push(db);
    const r = await restore([dump, db], `${db}\n`);
    expect(r.code, r.out).toBe(0);
  });

  it('refuses without a matching confirmation (Review Focus 1)', async () => {
    const db = target('noconfirm');
    created.push(db);
    expect((await restore([dump, db])).code).not.toBe(0);
    expect((await restore([dump, db, '--confirm', 'epe'])).code).not.toBe(0);
    expect(await exists(db)).toBe(false);
  });

  it('never restores over a database that has tables (Review Focus 1)', async () => {
    const db = target('twice');
    created.push(db);
    expect((await restore([dump, db, '--confirm', db])).code).toBe(0);
    const before = await count(db, 'users');
    const again = await restore([dump, db, '--confirm', db]);
    expect(again.code).not.toBe(0);
    expect(again.out).toContain('ฐานข้อมูลปลายทางมีข้อมูลอยู่แล้ว');
    expect(await count(db, 'users')).toBe(before);
  });

  it('refuses a damaged or unverifiable file (Review Focus 1)', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'epe-bad-'));
    dirs.push(dir);
    const copy = join(dir, 'epe-db-x.dump');
    await writeFile(copy, await readFile(dump));
    await writeFile(
      `${copy}.sha256`,
      (await readFile(`${dump}.sha256`, 'utf8')).replace(/epe-db-\S+/, 'epe-db-x.dump'),
    );
    await appendFile(copy, 'x');
    const db = target('bad');
    created.push(db);
    expect((await restore([copy, db, '--confirm', db])).code).not.toBe(0);
    const bare = join(dir, 'epe-db-y.dump');
    await writeFile(bare, await readFile(dump));
    expect((await restore([bare, db, '--confirm', db])).code).not.toBe(0);
    expect(await exists(db)).toBe(false);
  });

  it('refuses system databases as targets (final review)', async () => {
    for (const db of ['postgres', 'template1']) {
      expect((await restore([dump, db, '--confirm', db])).code).not.toBe(0);
    }
  });

  it('restores uploads on their own into an empty folder (final review I3)', async () => {
    const out = join(await mkdtemp(join(tmpdir(), 'epe-up-only-')), 'files');
    dirs.push(out);
    const r = await restore(['uploads', uploadsArchive, out]);
    expect(r.code, r.out).toBe(0);
    expect(await readdir(out)).toContain('logo.webp');
    expect((await restore(['uploads', uploadsArchive, out])).code).not.toBe(0);
  });

  it('contains no command that drops a database', async () => {
    const text = await readFile(RESTORE, 'utf8');
    expect(text).not.toMatch(/\bdrop\s+database\b|\bdropdb\b/i);
  });

  it('extracts uploads only into an empty folder', async () => {
    const db = target('uploads');
    created.push(db);
    const out = join(await mkdtemp(join(tmpdir(), 'epe-up-')), 'restored');
    dirs.push(out);
    const r = await restore([
      dump,
      db,
      '--confirm',
      db,
      '--uploads',
      uploadsArchive,
      '--uploads-dir',
      out,
    ]);
    expect(r.code, r.out).toBe(0);
    expect(await readdir(out)).toContain('logo.webp');

    const busy = await mkdtemp(join(tmpdir(), 'epe-busy-'));
    dirs.push(busy);
    await mkdir(join(busy, 'x'));
    const db2 = target('uploads2');
    created.push(db2);
    const r2 = await restore([
      dump,
      db2,
      '--confirm',
      db2,
      '--uploads',
      uploadsArchive,
      '--uploads-dir',
      busy,
    ]);
    expect(r2.code).not.toBe(0);
  });
});
