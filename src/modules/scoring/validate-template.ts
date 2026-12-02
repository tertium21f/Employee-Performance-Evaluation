import { D, toFixedHalfUp, type Decimal } from './decimal';
import { maxScoreOf } from './question-score';
import type { ScoringQuestion, ScoringTemplate } from './types';

export type TemplateIssueCode =
  | 'NO_SECTIONS'
  | 'NO_SCORED_SECTION'
  | 'EMPTY_SECTION'
  | 'SECTION_WEIGHT_SUM'
  | 'QUESTION_WEIGHT_SUM'
  | 'WEIGHT_OUT_OF_RANGE'
  | 'TEXT_SECTION_HAS_WEIGHT'
  | 'TEXT_QUESTION_HAS_WEIGHT'
  | 'MAX_SCORE_NOT_POSITIVE'
  | 'OPTIONS_REQUIRED'
  | 'DUPLICATE_OPTION_ID'
  | 'NUMERIC_RANGE_INVALID'
  | 'NEGATIVE_SCORE';

export interface TemplateIssue {
  code: TemplateIssueCode;
  sectionId?: string;
  questionId?: string;
  actual?: string;
}

const ZERO = D('0');
const HUNDRED = D('100');
const inRange = (w: Decimal) => w.gt(ZERO) && w.lte(HUNDRED);

/** Question-level scoring rules (options, scores, numeric range, max > 0). TEXT questions have none. */
export function validateQuestionDefinition(q: ScoringQuestion): TemplateIssueCode[] {
  if (q.type === 'TEXT') return [];
  const codes: TemplateIssueCode[] = [];
  validateQuestionConfig(q, (c) => codes.push(c));
  return codes;
}

function validateQuestionConfig(q: ScoringQuestion, push: (code: TemplateIssueCode) => void) {
  if (q.type === 'RATING' || q.type === 'SINGLE_CHOICE') {
    const options = q.options ?? [];
    if (options.length < 2) push('OPTIONS_REQUIRED');
    if (options.some((o) => D(o.score).lt(ZERO))) push('NEGATIVE_SCORE');
    if (new Set(options.map((o) => o.id)).size !== options.length) push('DUPLICATE_OPTION_ID');
  }
  if (q.type === 'YES_NO' && q.yesNo) {
    if (D(q.yesNo.yesScore).lt(ZERO) || D(q.yesNo.noScore).lt(ZERO)) push('NEGATIVE_SCORE');
  }
  if (q.type === 'NUMERIC') {
    const n = q.numeric;
    if (!n || D(n.min).lt(ZERO) || !D(n.min).lt(D(n.max))) push('NUMERIC_RANGE_INVALID');
  }
  const max = maxScoreOf(q);
  if (max === null || !max.gt(ZERO)) push('MAX_SCORE_NOT_POSITIVE');
}

/** Publish-time checks (Design §8.3). Sums must equal exactly 100 — no tolerance. */
export function validateTemplate(t: ScoringTemplate): TemplateIssue[] {
  const issues: TemplateIssue[] = [];
  if (t.sections.length === 0) return [{ code: 'NO_SECTIONS' }];

  let sectionWeightSum = ZERO;
  let scoredSections = 0;

  for (const s of t.sections) {
    const sectionWeight = D(s.weight);
    if (s.questions.length === 0) {
      issues.push({ code: 'EMPTY_SECTION', sectionId: s.id });
      continue;
    }
    const scored = s.questions.filter((q) => q.type !== 'TEXT');

    for (const q of s.questions) {
      const push = (code: TemplateIssueCode) =>
        issues.push({ code, sectionId: s.id, questionId: q.id });
      if (q.type === 'TEXT') {
        if (!D(q.weight).eq(ZERO)) push('TEXT_QUESTION_HAS_WEIGHT');
        continue;
      }
      if (!inRange(D(q.weight))) push('WEIGHT_OUT_OF_RANGE');
      validateQuestionConfig(q, push);
    }

    if (scored.length === 0) {
      if (!sectionWeight.eq(ZERO))
        issues.push({ code: 'TEXT_SECTION_HAS_WEIGHT', sectionId: s.id });
      continue;
    }
    scoredSections++;
    sectionWeightSum = sectionWeightSum.plus(sectionWeight);
    if (!inRange(sectionWeight)) issues.push({ code: 'WEIGHT_OUT_OF_RANGE', sectionId: s.id });
    const questionSum = scored.reduce((sum, q) => sum.plus(D(q.weight)), ZERO);
    if (!questionSum.eq(HUNDRED)) {
      issues.push({
        code: 'QUESTION_WEIGHT_SUM',
        sectionId: s.id,
        actual: toFixedHalfUp(questionSum, 4),
      });
    }
  }

  if (scoredSections === 0) issues.push({ code: 'NO_SCORED_SECTION' });
  else if (!sectionWeightSum.eq(HUNDRED)) {
    issues.push({ code: 'SECTION_WEIGHT_SUM', actual: toFixedHalfUp(sectionWeightSum, 4) });
  }
  return issues;
}
