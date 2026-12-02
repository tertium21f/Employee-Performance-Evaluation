import { AppError } from '@/lib/errors';
import type { QuestionTypeValue } from './definition';

export interface QuestionFlags {
  isRequired: boolean;
  unansweredPolicy: 'EXCLUDE' | 'ZERO';
  allowNa: boolean;
  requireNaReason: boolean;
  requireComment: boolean;
}

/** Resolves flag combinations that cannot apply (used by the editors as the user toggles). */
export function normalizeFlags<F extends QuestionFlags>(f: F, type: QuestionTypeValue): F {
  const next = { ...f };
  if (!next.allowNa) next.requireNaReason = false;
  if (next.isRequired || type === 'TEXT') next.unansweredPolicy = 'EXCLUDE';
  if (type === 'TEXT') next.requireComment = false;
  return next;
}

const RULES: {
  flag: keyof QuestionFlags;
  broken: (f: QuestionFlags, t: QuestionTypeValue) => boolean;
  message: string;
  detail: string;
}[] = [
  {
    flag: 'requireComment',
    broken: (f, t) => f.requireComment && t === 'TEXT',
    message: 'คำถามแบบข้อความไม่มีช่องความคิดเห็นแยก จึงบังคับความคิดเห็นไม่ได้',
    detail: 'ใช้ไม่ได้กับคำถามแบบข้อความ',
  },
  {
    flag: 'requireNaReason',
    broken: (f) => f.requireNaReason && !f.allowNa,
    message: 'ต้องเปิดตัวเลือก N/A ก่อนจึงจะบังคับให้ระบุเหตุผลได้',
    detail: 'ต้องเปิด N/A ก่อน',
  },
  {
    flag: 'unansweredPolicy',
    broken: (f, t) => f.unansweredPolicy === 'ZERO' && (f.isRequired || t === 'TEXT'),
    message: '"นับเป็น 0 เมื่อไม่ตอบ" ใช้ได้เฉพาะคำถามที่ไม่บังคับและนับคะแนน',
    detail: 'ใช้ได้เฉพาะคำถามที่ไม่บังคับ',
  },
];

/** `{}` when the flags are consistent; otherwise one Thai message per offending flag. */
export function flagIssues(f: QuestionFlags, type: QuestionTypeValue): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const r of RULES) if (r.broken(f, type)) out[r.flag] = [r.detail];
  return out;
}

export function assertFlags(f: QuestionFlags & { type: QuestionTypeValue }, pathPrefix = ''): void {
  const rule = RULES.find((r) => r.broken(f, f.type));
  if (rule) {
    throw new AppError('VALIDATION', rule.message, {
      [`${pathPrefix}${rule.flag}`]: [rule.detail],
    });
  }
}
