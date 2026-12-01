import type { ScoringQuestion } from '@/modules/scoring';
import type { QuestionTypeValue } from './definition';

export interface QuestionLike {
  id: string;
  type: QuestionTypeValue;
  config: unknown;
  options: { id: string; score: string | { toString(): string } }[];
  isRequired: boolean;
  unansweredPolicy: 'EXCLUDE' | 'ZERO';
  allowNa: boolean;
  requireNaReason: boolean;
  requireComment: boolean;
}

const str = (v: unknown) => (v === undefined || v === null ? '0' : String(v));

/** Converts a bank question (or a template snapshot) into the Scoring Engine's shape. */
export function toScoringQuestion(q: QuestionLike, weight = '100'): ScoringQuestion {
  const config = (q.config ?? {}) as Record<string, unknown>;
  const base: ScoringQuestion = {
    id: q.id,
    type: q.type,
    weight,
    isRequired: q.isRequired,
    unansweredPolicy: q.unansweredPolicy,
    allowNa: q.allowNa,
    requireNaReason: q.requireNaReason,
    requireComment: q.requireComment,
  };
  if (q.type === 'RATING' || q.type === 'SINGLE_CHOICE') {
    base.options = q.options.map((o) => ({ id: o.id, score: o.score.toString() }));
  } else if (q.type === 'NUMERIC') {
    base.numeric = { min: str(config.min), max: str(config.max) };
  } else if (q.type === 'YES_NO') {
    base.yesNo = { yesScore: str(config.yesScore), noScore: str(config.noScore) };
  }
  return base;
}
