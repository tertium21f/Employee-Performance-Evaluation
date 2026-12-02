import { describe, expect, it } from 'vitest';
import { nextCopyCode } from '@/lib/codes';

describe('nextCopyCode', () => {
  it('appends -COPY, then -COPY-2, … skipping codes that exist', async () => {
    const taken = new Set(['Q1-COPY', 'Q1-COPY-2']);
    expect(await nextCopyCode(async (c) => taken.has(c), 'Q1')).toBe('Q1-COPY-3');
    expect(await nextCopyCode(async () => false, 'Q1')).toBe('Q1-COPY');
  });

  it('truncates the base so the result fits in 30 characters', async () => {
    const code = await nextCopyCode(async () => false, 'A'.repeat(30));
    expect(code).toBe(`${'A'.repeat(25)}-COPY`);
  });
});
