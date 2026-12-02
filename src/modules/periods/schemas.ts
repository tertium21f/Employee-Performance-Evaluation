import { z } from 'zod';
import { codeSchema } from '@/lib/codes';
import { parseFlexibleDate } from '@/lib/dates';

/** YYYY-MM-DD (a Buddhist-era year as typed by Thai users is converted, D-32). */
export const dateOnly = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const d = parseFlexibleDate(v);
    if (!d) {
      ctx.addIssue({ code: 'custom', message: 'วันที่ไม่ถูกต้อง' });
      return z.NEVER;
    }
    return d;
  });

const nullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

const fields = {
  code: codeSchema,
  name: z.string().trim().min(1, 'กรุณากรอกชื่อรอบการประเมิน').max(200),
  year: z.number().int().min(2000, 'ปีต้องอยู่ระหว่าง 2000–2100').max(2100, 'ปีต้องอยู่ระหว่าง 2000–2100'),
  performanceStart: dateOnly,
  performanceEnd: dateOnly,
  openDate: dateOnly,
  dueDate: dateOnly,
  approvalDueDate: dateOnly,
  description: nullableText(2000),
  scoreVisibleToEvaluator: z
    .boolean()
    .nullish()
    .transform((v) => v ?? null),
};

type Dates = Partial<
  Record<'performanceStart' | 'performanceEnd' | 'openDate' | 'dueDate' | 'approvalDueDate', string>
>;

/** Date order rules; each problem is reported on the later field. */
export function dateOrderIssues(d: Dates): { path: string; message: string }[] {
  const out: { path: string; message: string }[] = [];
  const before = (a?: string, b?: string) => !!a && !!b && b < a;
  if (before(d.performanceStart, d.performanceEnd))
    out.push({ path: 'performanceEnd', message: 'วันสิ้นสุดช่วงประเมินต้องไม่ก่อนวันเริ่ม' });
  if (before(d.openDate, d.dueDate))
    out.push({ path: 'dueDate', message: 'กำหนดส่งต้องไม่ก่อนวันเปิดประเมิน' });
  if (before(d.dueDate, d.approvalDueDate))
    out.push({ path: 'approvalDueDate', message: 'กำหนดอนุมัติต้องไม่ก่อนกำหนดส่ง' });
  return out;
}

export const periodInput = z.object(fields).superRefine((v, ctx) => {
  for (const i of dateOrderIssues(v))
    ctx.addIssue({ code: 'custom', path: [i.path], message: i.message });
});
export type PeriodInput = z.output<typeof periodInput>;

/** All fields optional; date order is checked against the merged record in the service. */
export const periodPatch = z.object({
  version: z.number().int().min(1),
  ...Object.fromEntries(Object.entries(fields).map(([k, s]) => [k, s.optional()])),
}) as unknown as z.ZodType<{ version: number } & Partial<PeriodInput>>;
