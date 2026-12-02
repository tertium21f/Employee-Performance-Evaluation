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
    let v: { high: number; critical: number };
    try {
      v = JSON.parse(out).metadata.vulnerabilities;
    } catch {
      // usually no network to the registry: say so instead of failing with a bare JSON error
      throw new Error(
        `pnpm audit gave no usable report (offline? set SKIP_AUDIT=1 to skip). Output: ${out.slice(0, 300) || '(empty)'}`,
      );
    }
    if (!v) throw new Error(`pnpm audit report has no vulnerability counts: ${out.slice(0, 300)}`);
    expect({ high: v.high, critical: v.critical }).toEqual({ high: 0, critical: 0 });
  }, 90_000);
});
