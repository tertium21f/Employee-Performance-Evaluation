import type { z } from 'zod';

/**
 * Validates URL search params one key at a time (Review Focus 5): a bad value drops only its own
 * key instead of the whole query, and unknown keys are dropped. Values stay as the strings given.
 */
export function keepValid(
  schema: z.ZodObject,
  raw: Record<string, string>,
): { query: Record<string, string>; dropped: string[] } {
  const shape = schema.shape as Record<string, z.ZodType>;
  const query: Record<string, string> = {};
  const dropped: string[] = [];
  for (const [key, value] of Object.entries(raw)) {
    const field = shape[key];
    if (field && field.safeParse(value).success) query[key] = value;
    else dropped.push(key);
  }
  return { query, dropped };
}
