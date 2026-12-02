import { D, toFixedHalfUp, type Decimal } from './decimal';
import { actualScoreOf, isUnanswered, maxScoreOf } from './question-score';
import type {
  Answer,
  QuestionResult,
  QuestionStatus,
  ScoreOutcome,
  ScoringIssue,
  ScoringQuestion,
  ScoringTemplate,
  SectionResult,
} from './types';

const OUT_DP = 4;
const RAW_DP = 10;
const ZERO = D('0');
const HUNDRED = D('100');
const fmt = (d: Decimal) => toFixedHalfUp(d, OUT_DP);
const isBlank = (s: string | undefined) => (s ?? '').trim() === '';

interface Evaluated {
  q: ScoringQuestion;
  status: QuestionStatus;
  actual: Decimal | null;
  max: Decimal | null;
}

function evaluateQuestion(
  q: ScoringQuestion,
  a: Answer | undefined,
  sectionId: string,
  issues: ScoringIssue[],
): Evaluated {
  const issue = (code: ScoringIssue['code']) => issues.push({ code, sectionId, questionId: q.id });
  const max = maxScoreOf(q);
  const unanswered = isUnanswered(q, a);

  if (!unanswered && !a?.isNa && q.requireComment && isBlank(a?.comment)) issue('COMMENT_REQUIRED');

  if (q.type === 'TEXT') {
    if (a?.isNa) {
      if (!q.allowNa) issue('NA_NOT_ALLOWED');
      else if (q.requireNaReason && isBlank(a.naReason)) issue('NA_REASON_REQUIRED');
    } else if (unanswered && q.isRequired) {
      issue('REQUIRED_UNANSWERED');
    }
    return { q, status: 'NOT_SCORED', actual: null, max: null };
  }
  if (a?.isNa) {
    if (!q.allowNa) {
      issue('NA_NOT_ALLOWED');
      return { q, status: 'INVALID', actual: null, max };
    }
    if (q.requireNaReason && isBlank(a.naReason)) issue('NA_REASON_REQUIRED');
    return { q, status: 'NA', actual: null, max };
  }
  if (unanswered) {
    if (q.isRequired) {
      issue('REQUIRED_UNANSWERED');
      return { q, status: 'UNANSWERED_EXCLUDED', actual: null, max };
    }
    return q.unansweredPolicy === 'ZERO'
      ? { q, status: 'UNANSWERED_ZERO', actual: ZERO, max }
      : { q, status: 'UNANSWERED_EXCLUDED', actual: null, max };
  }
  const actual = a ? actualScoreOf(q, a) : { invalid: true as const };
  if ('invalid' in actual) {
    issue('INVALID_ANSWER');
    return { q, status: 'INVALID', actual: null, max };
  }
  return { q, status: 'COUNTED', actual: actual.value, max };
}

const counts = (e: Evaluated) =>
  (e.status === 'COUNTED' || e.status === 'UNANSWERED_ZERO') && e.max !== null && e.max.gt(0);

/**
 * Spec §5: normalized = actual/max×100; section = Σ normalized × effectiveWeight / 100 where
 * excluded (N/A, unanswered EXCLUDE, invalid) weights are removed and the rest re-proportioned;
 * final = Σ section × sectionWeight / 100 over sections that have a score, rounded HALF_UP once.
 * Submission must be blocked whenever `issues` is non-empty.
 */
export function calculateScore(
  template: ScoringTemplate,
  answers: Answer[],
  opts: { precision: number },
): ScoreOutcome {
  const issues: ScoringIssue[] = [];
  const byQuestion = new Map(answers.map((a) => [a.questionId, a]));
  const known = new Set(template.sections.flatMap((s) => s.questions.map((q) => q.id)));
  for (const a of answers) {
    if (!known.has(a.questionId))
      issues.push({ code: 'UNKNOWN_QUESTION', questionId: a.questionId });
  }

  const sections = template.sections.map((s) => {
    const evaluated = s.questions.map((q) =>
      evaluateQuestion(q, byQuestion.get(q.id), s.id, issues),
    );
    const counted = evaluated.filter(counts);
    const weightSum = counted.reduce((sum, e) => sum.plus(D(e.q.weight)), ZERO);
    const scored = evaluated.some((e) => e.q.type !== 'TEXT');

    let raw: Decimal | null = null;
    const questions: QuestionResult[] = evaluated.map((e) => {
      const isCounted = counts(e) && weightSum.gt(0);
      const normalized =
        e.actual !== null && e.max !== null && e.max.gt(0)
          ? e.actual.div(e.max).times(HUNDRED)
          : null;
      const effectiveWeight = isCounted ? D(e.q.weight).times(HUNDRED).div(weightSum) : ZERO;
      const weighted =
        isCounted && normalized ? normalized.times(effectiveWeight).div(HUNDRED) : ZERO;
      if (isCounted) raw = (raw ?? ZERO).plus(weighted);
      return {
        questionId: e.q.id,
        status: e.status,
        actual: e.actual ? fmt(e.actual) : null,
        max: e.max ? fmt(e.max) : null,
        normalized: normalized ? fmt(normalized) : null,
        weight: fmt(D(e.q.weight)),
        effectiveWeight: fmt(effectiveWeight),
        weightedScore: fmt(weighted),
      };
    });

    // A scored section with nothing counted must block submission (U1, Design §8.2) unless a
    // more specific issue (required unanswered / invalid answer) already explains it.
    const explained = issues.some(
      (i) =>
        i.sectionId === s.id &&
        (i.code === 'REQUIRED_UNANSWERED' ||
          i.code === 'INVALID_ANSWER' ||
          i.code === 'NA_NOT_ALLOWED'),
    );
    if (scored && raw === null && !explained) {
      issues.push({ code: 'SECTION_ALL_NA', sectionId: s.id });
    }
    return { s, scored, raw: raw as Decimal | null, questions };
  });

  const withScore = sections.filter((x) => x.scored && x.raw !== null);
  const sectionWeightSum = withScore.reduce((sum, x) => sum.plus(D(x.s.weight)), ZERO);
  let finalRaw: Decimal | null = null;

  const sectionResults: SectionResult[] = sections.map((x) => {
    const included = x.scored && x.raw !== null && sectionWeightSum.gt(0);
    const effectiveWeight = included ? D(x.s.weight).times(HUNDRED).div(sectionWeightSum) : ZERO;
    const weighted = included && x.raw ? x.raw.times(effectiveWeight).div(HUNDRED) : ZERO;
    if (included) finalRaw = (finalRaw ?? ZERO).plus(weighted);
    return {
      sectionId: x.s.id,
      weight: fmt(D(x.s.weight)),
      effectiveWeight: fmt(effectiveWeight),
      scored: x.scored,
      rawScore: x.raw ? fmt(x.raw) : null,
      weightedScore: fmt(weighted),
      questions: x.questions,
    };
  });

  const clamped = finalRaw === null ? null : clamp0to100(finalRaw);
  return {
    result: {
      finalRaw: finalRaw === null ? null : toFixedHalfUp(finalRaw, RAW_DP),
      final: clamped === null ? null : toFixedHalfUp(clamped, opts.precision),
      precision: opts.precision,
      sections: sectionResults,
    },
    issues,
  };
}

function clamp0to100(d: Decimal): Decimal {
  return d.lt(ZERO) ? ZERO : d.gt(HUNDRED) ? HUNDRED : d;
}
