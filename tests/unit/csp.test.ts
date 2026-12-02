import { describe, expect, it } from 'vitest';
import { API_CSP, newNonce, pageCsp } from '@/lib/csp';

describe('content security policy', () => {
  it('locks scripts to the per-request nonce in production', () => {
    const csp = pageCsp('abc', { dev: false, https: true });
    expect(csp).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toContain('upgrade-insecure-requests');
    expect(csp).not.toContain('unsafe-eval');
  });
  it('allows eval only in development and upgrades only over https', () => {
    const csp = pageCsp('abc', { dev: true, https: false });
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).not.toContain('upgrade-insecure-requests');
  });
  it('makes a fresh nonce every time; API responses get a deny-all policy', () => {
    expect(newNonce()).not.toBe(newNonce());
    expect(newNonce()).toMatch(/^[A-Za-z0-9+/=]{20,}$/);
    expect(API_CSP).toBe("default-src 'none'; frame-ancestors 'none'");
  });
});
