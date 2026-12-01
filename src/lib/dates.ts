/** Calendar dates (no time) are exchanged as `YYYY-MM-DD` in the Gregorian calendar. */

const ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
const DMY = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const MIN_YEAR = 1950;
const MAX_YEAR = 2100;
/** Years above this are Buddhist Era (พ.ศ.) and are converted by subtracting 543 (D-32). */
const BE_THRESHOLD = 2400;

const pad = (n: number) => String(n).padStart(2, '0');

function build(year: number, month: number, day: number): string | null {
  const y = year > BE_THRESHOLD ? year - 543 : year;
  if (y < MIN_YEAR || y > MAX_YEAR) return null;
  const d = new Date(Date.UTC(y, month - 1, day));
  // round-trip check rejects impossible dates such as 31/02 instead of rolling them over
  if (d.getUTCFullYear() !== y || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day)
    return null;
  return `${y}-${pad(month)}-${pad(day)}`;
}

/** Accepts Excel Date cells, `YYYY-MM-DD` and `D/M/YYYY` (either calendar). Returns null if invalid. */
export function parseFlexibleDate(input: unknown): string | null {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return null;
    return build(input.getUTCFullYear(), input.getUTCMonth() + 1, input.getUTCDate());
  }
  if (typeof input !== 'string') return null;
  const s = input.trim();
  let m = ISO.exec(s);
  if (m) return build(Number(m[1]), Number(m[2]), Number(m[3]));
  m = DMY.exec(s);
  if (m) return build(Number(m[3]), Number(m[2]), Number(m[1]));
  return null;
}

/** For Prisma `@db.Date` columns: midnight UTC of that calendar day. */
export function toDateOnly(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
}

export function fromDateOnly(date: Date): string {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** `dd/MM/yyyy` in the Buddhist calendar (Thai UI default). */
export function formatThaiDate(value: Date | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const iso = typeof value === 'string' ? value.slice(0, 10) : fromDateOnly(value);
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${Number(y) + 543}`;
}

const BANGKOK_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Bangkok',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Calendar day (`YYYY-MM-DD`) of a timestamp as seen in Asia/Bangkok (spec §7: display in Bangkok time). */
export function bangkokDateOf(instant: Date): string {
  return BANGKOK_DAY.format(instant);
}
