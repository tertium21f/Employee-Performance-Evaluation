import { z } from 'zod';

export const MAX_SECTIONS = 20;
export const MAX_QUESTIONS = 200;

/** Decimal weight 0–100 with at most 4 decimals (stored as Decimal(9,4)). */
export const weightString = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,4})?$/, 'น้ำหนักต้องเป็นตัวเลข 0–100 ทศนิยมไม่เกิน 4 ตำแหน่ง')
  .refine((v) => Number(v) <= 100, 'น้ำหนักต้องไม่เกิน 100');

const nullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `ยาวได้ไม่เกิน ${max} ตัวอักษร`)
    .nullish()
    .transform((v) => v || null);

export const draftQuestionSchema = z
  .object({
    id: z.uuid().optional(),
    sourceQuestionId: z.uuid().optional(),
    refresh: z.boolean().optional(),
    weight: weightString,
    guidance: nullableText(1000),
    isRequired: z.boolean(),
    unansweredPolicy: z.enum(['EXCLUDE', 'ZERO']),
    allowNa: z.boolean(),
    requireNaReason: z.boolean(),
    requireComment: z.boolean(),
  })
  .refine((q) => !!q.id || !!q.sourceQuestionId, 'ต้องระบุคำถาม');

export const draftSectionSchema = z.object({
  title: z.string().trim().min(1, 'กรุณากรอกชื่อ Section').max(200),
  description: nullableText(1000),
  weight: weightString,
  questions: z.array(draftQuestionSchema).max(MAX_QUESTIONS),
});

export const draftContentSchema = z.object({
  version: z.number().int().min(1),
  name: z.string().trim().min(1, 'กรุณากรอกชื่อแบบประเมิน').max(200),
  description: nullableText(2000),
  evaluatorInstructions: nullableText(5000),
  sections: z
    .array(draftSectionSchema)
    .max(MAX_SECTIONS, `มีได้ไม่เกิน ${MAX_SECTIONS} Section`)
    .refine(
      (s) => s.reduce((n, x) => n + x.questions.length, 0) <= MAX_QUESTIONS,
      `มีคำถามได้ไม่เกิน ${MAX_QUESTIONS} ข้อต่อแบบประเมิน`,
    ),
});

export type DraftContent = z.output<typeof draftContentSchema>;
export type DraftQuestion = z.output<typeof draftQuestionSchema>;
