import { z } from 'zod';

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** Flattens Next.js searchParams / URLSearchParams to single string values (first wins). */
export function searchParamsToObject(
  sp: URLSearchParams | Record<string, string | string[] | undefined>,
): Record<string, string> {
  if (sp instanceof URLSearchParams) return Object.fromEntries(sp);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(sp)) {
    const first = Array.isArray(v) ? v[0] : v;
    if (first !== undefined) out[k] = first;
  }
  return out;
}

/** Optional filter value: empty strings count as "not set". */
export const optionalText = z
  .string()
  .trim()
  .max(100)
  .optional()
  .transform((v) => (v ? v : undefined));

/**
 * `active=true|false` filter. Also accepts the already-parsed boolean so parsing is idempotent:
 * list pages parse searchParams and the service parses the result again.
 */
export const activeFilter = z
  .union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')])
  .optional();
