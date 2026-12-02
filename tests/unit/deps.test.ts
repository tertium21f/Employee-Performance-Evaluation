import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

/** Requirements §10 / M12: no high or critical advisories in production dependencies. */
describe.skipIf(process.env.SKIP_AUDIT === '1')('dependency audit', () => {
  it('has no high or critical vulnerabilities in production dependencies', () => {
    let out = '';
    try {
      out = execFileSync('pnpm', ['audit', '--prod', '--json'], {
        encoding: 'utf8',
        timeout: 60_000,
      });
    } catch (e) {
      out = (e as { stdout?: string }).stdout ?? ''; // pnpm audit exits non-zero when it finds anything
    }
    const v = JSON.parse(out).metadata.vulnerabilities;
    expect({ high: v.high, critical: v.critical }).toEqual({ high: 0, critical: 0 });
  }, 90_000);
});
