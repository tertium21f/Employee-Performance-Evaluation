import type {
  Answer,
  QuestionType,
  ScoringQuestion,
  ScoringSection,
  ScoringTemplate,
} from '@/modules/scoring';

/** Spec §4.4 default rating mapping: rating level → actual score. */
export const RATING_SCORES = ['20', '50', '80', '90', '100'] as const;

export function question(
  id: string,
  type: QuestionType,
  weight: string,
  overrides: Partial<ScoringQuestion> = {},
): ScoringQuestion {
  const base: ScoringQuestion = {
    id,
    type,
    weight,
    isRequired: true,
    unansweredPolicy: 'EXCLUDE',
    allowNa: true,
    requireNaReason: false,
    requireComment: false,
  };
  if (type === 'RATING') {
    base.options = RATING_SCORES.map((score, i) => ({ id: `${id}-r${i + 1}`, score }));
  }
  if (type === 'YES_NO') base.yesNo = { yesScore: '100', noScore: '0' };
  if (type === 'NUMERIC') base.numeric = { min: '0', max: '10' };
  return { ...base, ...overrides };
}

export function section(id: string, weight: string, questions: ScoringQuestion[]): ScoringSection {
  return { id, weight, questions };
}

/** Spec §4.6 example: แบบประเมินพนักงานจัดสินค้า. */
export function pickerTemplate(
  overrideA: Partial<ScoringQuestion> = {},
  extraSections: ScoringSection[] = [],
): ScoringTemplate {
  return {
    sections: [
      section(
        'A',
        '30',
        ['a1', 'a2', 'a3', 'a4'].map((id) => question(id, 'RATING', '25', overrideA)),
      ),
      section('B', '70', [
        question('b1', 'RATING', '20'),
        question('b2', 'RATING', '20'),
        question('b3', 'RATING', '15'),
        question('b4', 'RATING', '15'),
        question('b5', 'YES_NO', '15'),
        question('b6', 'NUMERIC', '15'),
      ]),
      ...extraSections,
    ],
  };
}

export const rating = (questionId: string, level: number): Answer => ({
  questionId,
  optionId: `${questionId}-r${level}`,
});
export const na = (questionId: string, naReason?: string): Answer => ({
  questionId,
  isNa: true,
  naReason,
});

/** B = [5,5,4,4] + yes + numeric 8 → 100,100,90,90,100,80 → 94.0000 */
export const sectionBAnswers: Answer[] = [
  rating('b1', 5),
  rating('b2', 5),
  rating('b3', 4),
  rating('b4', 4),
  { questionId: 'b5', booleanValue: true },
  { questionId: 'b6', numericValue: '8' },
];
