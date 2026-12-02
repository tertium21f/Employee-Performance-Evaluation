import { execFile } from 'node:child_process';
import { mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, describe, expect, it } from 'vitest';

const run = promisify(execFile);
const HEALTH = resolve('deploy/backup/healthcheck.sh');
const dirs: string[] = [];
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);

async function check(env: Record<string, string>) {
  try {
    await run('bash', [HEALTH], {
      env: { PATH: process.env.PATH, ...env } as unknown as NodeJS.ProcessEnv,
    });
    return 0;
  } catch (e) {
    return (e as { code: number }).code;
  }
}
async function setup(files: Record<string, number>, marked = true) {
  const target = await mkdtemp(join(tmpdir(), 'epe-hc-target-'));
  const state = await mkdtemp(join(tmpdir(), 'epe-hc-state-'));
  dirs.push(target, state);
  if (marked) await writeFile(join(target, '.epe-backup-target'), '');
  for (const [name, age] of Object.entries(files)) {
    await writeFile(join(state, name), '');
    await utimes(join(state, name), hoursAgo(age), hoursAgo(age));
  }
  return { BACKUP_DIR: target, BACKUP_STATE_DIR: state, HEALTH_SKIP_CROND: '1' };
}

afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

describe('backup healthcheck (final review I6)', () => {
  it('is healthy right after start and after a recent success', async () => {
    expect(await check(await setup({ started: 1 }))).toBe(0);
    expect(await check(await setup({ started: 100, 'last-success': 2 }))).toBe(0);
  });
  it('is unhealthy when the last run failed, backups are stale, or the target is not marked', async () => {
    expect(
      await check(await setup({ started: 100, 'last-success': 30, 'last-failure': 1 })),
    ).not.toBe(0);
    expect(await check(await setup({ started: 100, 'last-success': 30 }))).not.toBe(0);
    expect(await check(await setup({ started: 30 }))).not.toBe(0);
    expect(await check(await setup({ started: 1 }, false))).not.toBe(0);
  });
});
