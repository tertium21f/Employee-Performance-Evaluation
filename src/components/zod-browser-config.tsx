'use client';

import { z } from 'zod';

// Zod 4 probes for JIT support with `Function("")`. The probe is caught, but under the strict CSP
// (no 'unsafe-eval', D-76) the browser still reports a violation on every page that parses a form
// schema. jitless mode skips the probe; client-side schemas are small, so the speed-up is not missed.
if (typeof window !== 'undefined') z.config({ jitless: true });

export function ZodBrowserConfig() {
  return null;
}
