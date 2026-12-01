/** Client-safe: which leaves changed between an audit row's previous and new value. */

export interface ValueChange {
  path: string;
  before: unknown;
  after: unknown;
}

const isContainer = (v: unknown): v is Record<string, unknown> | unknown[] =>
  typeof v === 'object' && v !== null;

const join = (base: string, key: string | number) =>
  typeof key === 'number' ? `${base}[${key}]` : base ? `${base}.${key}` : key;

function walk(before: unknown, after: unknown, path: string, out: ValueChange[]) {
  if (isContainer(before) || isContainer(after)) {
    const b = isContainer(before) ? before : undefined;
    const a = isContainer(after) ? after : undefined;
    // a container replaced by a scalar (or the reverse): report the scalar side as is
    if (
      (before !== undefined && before !== null && !b) ||
      (after !== undefined && after !== null && !a)
    ) {
      out.push({ path, before, after });
      return;
    }
    const array = Array.isArray(b ?? a);
    const keys = array
      ? [
          ...Array(
            Math.max(
              (b as unknown[] | undefined)?.length ?? 0,
              (a as unknown[] | undefined)?.length ?? 0,
            ),
          ).keys(),
        ]
      : [...new Set([...Object.keys(b ?? {}), ...Object.keys(a ?? {})])].sort();
    for (const k of keys) {
      walk(
        (b as Record<string | number, unknown> | undefined)?.[k],
        (a as Record<string | number, unknown> | undefined)?.[k],
        join(path, k),
        out,
      );
    }
    return;
  }
  const norm = (v: unknown) => (v === null ? undefined : v);
  if (norm(before) !== norm(after)) out.push({ path, before: norm(before), after: norm(after) });
}

export function diffValues(before: unknown, after: unknown): ValueChange[] {
  const out: ValueChange[] = [];
  walk(before, after, '', out);
  return out;
}
