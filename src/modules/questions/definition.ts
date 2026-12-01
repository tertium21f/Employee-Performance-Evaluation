import { z } from 'zod';
import { AppError } from '@/lib/errors';
import { validateQuestionDefinition, type TemplateIssueCode } from '@/modules/scoring';
import { toScoringQuestion } from './mapping';

export const QUESTION_TYPES = ['RATING', 'NUMERIC', 'YES_NO', 'SINGLE_CHOICE', 'TEXT'] as const;
export type QuestionTypeValue = (typeof QUESTION_TYPES)[number];

export const scoreString = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,4})?$/, 'คะแนนต้องเป็นตัวเลขไม่ติดลบ ทศนิยมไม่เกิน 4 ตำแหน่ง')
  .refine((v) => Number(v) <= 9999, 'คะแนนต้องไม่เกิน 9999');

export interface OptionInput {
  valueLabel: string;
  description: string | null;
  score: string;
}

const optionSchema = z.object({
  valueLabel: z.string().trim().min(1, 'กรุณากรอกชื่อระดับ/ตัวเลือก').max(50),
  description: z
    .string()
    .trim()
    .max(200)
    .nullish()
    .transform((v) => v || null),
  score: scoreString,
});

const optionsSchema = z
  .array(optionSchema)
  .min(2, 'ต้องมีอย่างน้อย 2 ระดับ/ตัวเลือก')
  .max(20, 'มีได้ไม่เกิน 20 ระดับ/ตัวเลือก')
  .superRefine((opts, ctx) => {
    const seen = new Set<string>();
    opts.forEach((o, i) => {
      const key = o.valueLabel.toLowerCase();
      if (seen.has(key))
        ctx.addIssue({ code: 'custom', path: [i, 'valueLabel'], message: 'ชื่อระดับ/ตัวเลือกซ้ำกัน' });
      seen.add(key);
    });
  });

const empty = z
  .unknown()
  .optional()
  .transform((): Record<string, never> => ({}));
const noOptions = z
  .unknown()
  .optional()
  .transform((): [] => []);

export const questionDefinitionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('RATING'), options: optionsSchema, config: empty }),
  z.object({ type: z.literal('SINGLE_CHOICE'), options: optionsSchema, config: empty }),
  z.object({
    type: z.literal('NUMERIC'),
    options: noOptions,
    config: z.object({ min: scoreString, max: scoreString }),
  }),
  z.object({
    type: z.literal('YES_NO'),
    options: noOptions,
    config: z.object({ yesScore: scoreString, noScore: scoreString }),
  }),
  z.object({ type: z.literal('TEXT'), options: noOptions, config: empty }),
]);
export type QuestionDefinition = z.output<typeof questionDefinitionSchema>;

const ISSUE_MESSAGES: Partial<Record<TemplateIssueCode, string>> = {
  MAX_SCORE_NOT_POSITIVE: 'ต้องมีอย่างน้อยหนึ่งระดับ/ตัวเลือกที่คะแนนมากกว่า 0',
  NUMERIC_RANGE_INVALID: 'ค่าต่ำสุดต้องไม่ติดลบ และน้อยกว่าค่าสูงสุด',
  OPTIONS_REQUIRED: 'ต้องมีอย่างน้อย 2 ระดับ/ตัวเลือก',
  NEGATIVE_SCORE: 'คะแนนต้องไม่ติดลบ',
  DUPLICATE_OPTION_ID: 'ตัวเลือกซ้ำกัน',
};

/** Applies the Scoring Engine's own question rules, so the bank can never hold an unscorable question. */
export function assertScorableDefinition(def: QuestionDefinition): void {
  const q = toScoringQuestion({
    id: 'q',
    type: def.type,
    config: def.config,
    options: def.options.map((o, i) => ({ id: String(i), score: o.score })),
    isRequired: true,
    unansweredPolicy: 'EXCLUDE',
    allowNa: false,
    requireNaReason: false,
    requireComment: false,
  });
  const issues = validateQuestionDefinition(q);
  if (issues.length > 0) {
    const messages = issues.map((c) => ISSUE_MESSAGES[c] ?? c);
    throw new AppError('VALIDATION', messages[0], { definition: messages });
  }
}
