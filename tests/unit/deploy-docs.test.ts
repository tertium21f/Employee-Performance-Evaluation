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
