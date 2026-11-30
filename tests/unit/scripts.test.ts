import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { resolveMigrationUrl } from '../../prisma/database-url';
import { isMainModule } from '../../scripts/is-main';

describe('resolveMigrationUrl', () => {
  it('prefers DIRECT_URL', () => {
    expect(resolveMigrationUrl({ DIRECT_URL: 'direct', DATABASE_URL: 'pooled' })).toBe('direct');
  });

  it('falls back to DATABASE_URL when DIRECT_URL is empty (as shipped in .env.example)', () => {
    expect(resolveMigrationUrl({ DIRECT_URL: '', DATABASE_URL: 'pooled' })).toBe('pooled');
  });

  it('falls back to DATABASE_URL when DIRECT_URL is unset', () => {
    expect(resolveMigrationUrl({ DATABASE_URL: 'pooled' })).toBe('pooled');
  });
});

describe('isMainModule', () => {
  it('matches a script path containing spaces and Thai characters', () => {
    const path = '/home/user/โปรเจกต์ ประเมิน/prisma/seed-base.ts';
    expect(isMainModule(pathToFileURL(path).href, path)).toBe(true);
  });

  it('does not match a different file or a missing argv', () => {
    expect(isMainModule(pathToFileURL('/a/b.ts').href, '/a/c.ts')).toBe(false);
    expect(isMainModule(pathToFileURL('/a/b.ts').href, undefined)).toBe(false);
  });
});
