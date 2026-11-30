import { D, parseDecimalStrict, type Decimal } from './decimal';
import type { Answer, ScoringQuestion } from './types';

const MAX_NUMERIC_DP = 4;

function maxOf(values: Decimal[]): Decimal | null {
  return values.reduce<Decimal | null>((m, v) => (m === null || v.gt(m) ? v : m), null);
}

/** Highest achievable score of a question; null when the question is not scored (TEXT). */
export function maxScoreOf(q: ScoringQuestion): Decimal | null {
  switch (q.type) {
    case 'RATING':
    case 'SINGLE_CHOICE':
      return maxOf((q.options ?? []).map((o) => D(o.score)));
    case 'YES_NO':
      return q.yesNo ? maxOf([D(q.yesNo.yesScore), D(q.yesNo.noScore)]) : null;
    case 'NUMERIC':
      return q.numeric ? D(q.numeric.max) : null;
    case 'TEXT':
      return null;
  }
}

/** Actual score of an answered question. Caller must check the answer is not empty first. */
export function actualScoreOf(
  q: ScoringQuestion,
  a: Answer,
): { value: Decimal } | { invalid: true } {
  switch (q.type) {
    case 'RATING':
    case 'SINGLE_CHOICE': {
      const option = q.options?.find((o) => o.id === a.optionId);
      return option ? { value: D(option.score) } : { invalid: true };
    }
    case 'YES_NO': {
      if (!q.yesNo || typeof a.booleanValue !== 'boolean') return { invalid: true };
      return { value: D(a.booleanValue ? q.yesNo.yesScore : q.yesNo.noScore) };
    }
    case 'NUMERIC': {
      const value = parseDecimalStrict(a.numericValue ?? '');
      // stored as Decimal(14,4): more precision would be silently rounded on save
      if (!q.numeric || value === null || value.decimalPlaces() > MAX_NUMERIC_DP) {
        return { invalid: true };
      }
      if (value.lt(D(q.numeric.min)) || value.gt(D(q.numeric.max))) return { invalid: true };
      return { value };
    }
    case 'TEXT':
      return { invalid: true };
  }
}

/** True when the evaluator gave no value (and did not mark N/A). */
export function isUnanswered(q: ScoringQuestion, a: Answer | undefined): boolean {
  if (!a || a.isNa) return !a;
  switch (q.type) {
    case 'RATING':
    case 'SINGLE_CHOICE':
      return a.optionId === undefined || a.optionId === '';
    case 'YES_NO':
      return a.booleanValue === undefined;
    case 'NUMERIC':
      return a.numericValue === undefined || a.numericValue.trim() === '';
    case 'TEXT':
      return (a.textValue ?? '').trim() === '';
  }
}
