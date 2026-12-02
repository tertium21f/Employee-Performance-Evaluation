import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('deployment docs (final review I2)', () => {
  it('generate URL-safe database passwords, the same way the smoke test does', () => {
    const doc = readFileSync('docs/deployment.md', 'utf8');
    const row = doc.split('\n').find((l) => l.includes('POSTGRES_PASSWORD'))!;
    expect(row).toContain('openssl rand -hex');
    expect(row).not.toContain('base64');
    expect(readFileSync('scripts/smoke-stack.sh', 'utf8')).toContain('openssl rand -hex');
  });
});

describe('first-install seeding (M12 minor)', () => {
  const doc = readFileSync('docs/deployment.md', 'utf8');
  it('never puts the admin password on the command line', () => {
    expect(doc).toContain('read -rs INITIAL_ADMIN_PASSWORD');
    expect(doc).toMatch(/-e INITIAL_ADMIN_PASSWORD app /);
    expect(doc).not.toMatch(/INITIAL_ADMIN_PASSWORD=['"<]/);
    expect(readFileSync('scripts/smoke-stack.sh', 'utf8')).toMatch(
      /-e INITIAL_ADMIN_PASSWORD app /,
    );
  });
  it('tells existing servers to remove the bootstrap password from .env', () => {
    expect(doc).toMatch(/ลบ `INITIAL_ADMIN_\*` ออกจาก `\.env`/);
  });
});
