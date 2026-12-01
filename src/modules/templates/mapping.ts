import { D, toFixedHalfUp, type ScoringTemplate } from '@/modules/scoring';
import { toScoringQuestion, type QuestionLike } from '@/modules/questions/mapping';

/** The parts of a template version the Scoring Engine needs (VersionDetail satisfies it). */
export interface VersionSnapshot {
  sections: { id: string; weight: string; questions: (QuestionLike & { weight: string })[] }[];
}

export function toScoringTemplate(v: VersionSnapshot): ScoringTemplate {
  return {
    sections: v.sections.map((s) => ({
      id: s.id,
      weight: s.weight,
      questions: s.questions.map((q) => toScoringQuestion(q, q.weight)),
    })),
  };
}

const sumOf = (values: string[]) => values.reduce((acc, w) => acc.plus(D(w || '0')), D('0'));

/** Live weight totals (decimal.js, 4 places). Only sections with scored questions count. */
export function weightSums(v: VersionSnapshot): {
  sections: { id: string; questionSum: string; scored: boolean }[];
  sectionSum: string;
} {
  const sections = v.sections.map((s) => {
    const scored = s.questions.filter((q) => q.type !== 'TEXT');
    return {
      id: s.id,
      questionSum: toFixedHalfUp(sumOf(scored.map((q) => q.weight)), 4),
      scored: scored.length > 0,
    };
  });
  const sectionSum = sumOf(v.sections.filter((_, i) => sections[i]!.scored).map((s) => s.weight));
  return { sections, sectionSum: toFixedHalfUp(sectionSum, 4) };
}
