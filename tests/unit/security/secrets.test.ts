import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const tracked = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter(Boolean);
const SKIP = [
  /^\.env\.example$/,
  /^tests\//,
  /^docs\//,
  /pnpm-lock\.yaml$/,
  /^src\/generated\//,
  /\.(png|jpe?g|webp|ico|woff2?|xlsx)$/,
];
const files = tracked.filter((f) => !SKIP.some((re) => re.test(f)));
const read = (f: string) => {
  try {
    return readFileSync(f, 'utf8');
  } catch {
    return '';
  }
};

describe('source code (Requirements §10: no credentials in the repository, no unsafe sinks)', () => {
  it('contains no private keys, secrets or credentials', () => {
    const patterns: [string, RegExp][] = [
      ['private key', /-----BEGIN (RSA |EC |OPENSSH |)PRIVATE KEY-----/],
      ['NEXTAUTH_SECRET value', /NEXTAUTH_SECRET\s*=\s*["']?[A-Za-z0-9+/=]{16,}/],
      ['database password', /postgres(?:ql)?:\/\/[^:\s/]+:(?!change_me@|build@|\$\{)[^@\s]{4,}@/],
      ['AWS key', /AKIA[0-9A-Z]{16}/],
    ];
    const hits = files.flatMap((f) => {
      const text = read(f);
      return patterns.filter(([, re]) => re.test(text)).map(([name]) => `${f}: ${name}`);
    });
    expect(hits).toEqual([]);
  });

  it('uses no raw-HTML or unsafe raw-SQL sinks', () => {
    const hits = files
      .filter((f) => f.startsWith('src/'))
      .filter((f) => /dangerouslySetInnerHTML|\$queryRawUnsafe|\$executeRawUnsafe/.test(read(f)));
    expect(hits).toEqual([]);
  });

  it('sends nothing to third-party services (no outbound URLs in application code)', () => {
    const hits = files
      .filter((f) => f.startsWith('src/'))
      .flatMap((f) =>
        [...read(f).matchAll(/fetch\(\s*['"`](https?:\/\/[^'"`]+)/g)].map((m) => `${f}: ${m[1]}`),
      );
    expect(hits).toEqual([]);
  });
});
