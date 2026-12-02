import { D } from '@/modules/scoring/decimal';

/** A band starts at minScore (exclusive or inclusive) and runs up to the band above it. */
export interface GradeItem {
  code: string;
  label: string;
  minScore: string;
  minInclusive: boolean;
}

export type GradingIssueCode =
  'EMPTY' | 'NOT_DESCENDING' | 'LOWEST_NOT_ZERO_INCLUSIVE' | 'OUT_OF_RANGE' | 'DUPLICATE_CODE';

export interface GradingIssue {
  code: GradingIssueCode;
  index?: number;
}

/**
 * Items are thresholds ordered high → low and the last must be "≥ 0", so bands can never
 * overlap or leave gaps and always cover 0–100 (Spec §5.5).
 */
export function validateGradingScale(items: GradeItem[]): GradingIssue[] {
  if (items.length === 0) return [{ code: 'EMPTY' }];
  const issues: GradingIssue[] = [];
  const seen = new Set<string>();

  items.forEach((item, index) => {
    const min = D(item.minScore);
    if (min.lt(0) || min.gt(100)) issues.push({ code: 'OUT_OF_RANGE', index });
    if (seen.has(item.code)) issues.push({ code: 'DUPLICATE_CODE', index });
    seen.add(item.code);

    const prev = items[index - 1];
    if (prev) {
      const prevMin = D(prev.minScore);
      const strictlyLower = prevMin.gt(min);
      const sameScoreSplit = prevMin.eq(min) && !prev.minInclusive && item.minInclusive;
      if (!strictlyLower && !sameScoreSplit) issues.push({ code: 'NOT_DESCENDING', index });
    }
  });

  const last = items[items.length - 1];
  if (!last || !D(last.minScore).eq(0) || !last.minInclusive) {
    issues.push({ code: 'LOWEST_NOT_ZERO_INCLUSIVE' });
  }
  return issues;
}

/** Score must already be rounded to the configured precision. Items must be valid. */
export function gradeFor(score: string, items: GradeItem[]): GradeItem {
  const s = D(score);
  if (s.lt(0) || s.gt(100)) throw new RangeError(`score out of range: ${score}`);
  const match = items.find((item) =>
    item.minInclusive ? s.gte(D(item.minScore)) : s.gt(D(item.minScore)),
  );
  if (!match) throw new RangeError(`no grade covers score ${score}`);
  return match;
}
