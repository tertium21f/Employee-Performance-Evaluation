import { describe, expect, it } from 'vitest';
import { calculateScore, type Answer } from '@/modules/scoring';
import { na, pickerTemplate, question, rating, section, sectionBAnswers } from './fixtures';

const opts = { precision: 2 };
const sectionOf = (o: ReturnType<typeof calculateScore>, id: string) => {
  const s = o.result.sections.find((x) => x.sectionId === id);
  if (!s) throw new Error(`section ${id} missing`);
  return s;
};
const questionOf = (o: ReturnType<typeof calculateScore>, sid: string, qid: string) => {
  const q = sectionOf(o, sid).questions.find((x) => x.questionId === qid);
  if (!q) throw new Error(`question ${qid} missing`);
  return q;
};

describe('calculateScore', () => {
  it('rating uses mapped score not rating number', () => {
    const o = calculateScore(
      pickerTemplate(),
      [...['a1', 'a2', 'a3', 'a4'].map((id) => rating(id, 3)), ...sectionBAnswers],
      opts,
    );
    expect(sectionOf(o, 'A').rawScore).toBe('80.0000');
  });

  it('full calculation', () => {
    const answers = [
      rating('a1', 5),
      rating('a2', 4),
      rating('a3', 3),
      rating('a4', 3),
      ...sectionBAnswers,
    ];
    const o = calculateScore(pickerTemplate(), answers, opts);
    expect(o.issues).toEqual([]);
    expect(sectionOf(o, 'A').rawScore).toBe('87.5000');
    expect(sectionOf(o, 'B').rawScore).toBe('94.0000');
    expect(questionOf(o, 'B', 'b6')).toMatchObject({
      status: 'COUNTED',
      actual: '8.0000',
      max: '10.0000',
      normalized: '80.0000',
      weightedScore: '12.0000',
    });
    expect(o.result.final).toBe('92.05');
    expect(o.result.finalRaw).toBe('92.0500000000');
  });

  it('na redistributes weight within section', () => {
    const answers = [
      rating('a1', 5),
      rating('a2', 4),
      rating('a3', 3),
      na('a4'),
      ...sectionBAnswers,
    ];
    const o = calculateScore(pickerTemplate(), answers, opts);
    expect(o.issues).toEqual([]);
    const a = sectionOf(o, 'A');
    expect(a.rawScore).toBe('90.0000');
    expect(a.questions.filter((q) => q.status === 'COUNTED').map((q) => q.effectiveWeight)).toEqual(
      ['33.3333', '33.3333', '33.3333'],
    );
    expect(questionOf(o, 'A', 'a4')).toMatchObject({ status: 'NA', effectiveWeight: '0.0000' });
  });

  it('all na section blocks', () => {
    const answers = [na('a1'), na('a2'), na('a3'), na('a4'), ...sectionBAnswers];
    const o = calculateScore(pickerTemplate(), answers, opts);
    expect(o.issues).toContainEqual({ code: 'SECTION_ALL_NA', sectionId: 'A' });
    expect(sectionOf(o, 'A').rawScore).toBeNull();
    expect(o.result.final).toBe('94.00');
  });

  it('na not allowed', () => {
    const o = calculateScore(pickerTemplate({ allowNa: false }), [na('a1')], opts);
    expect(o.issues).toContainEqual({ code: 'NA_NOT_ALLOWED', sectionId: 'A', questionId: 'a1' });
    expect(questionOf(o, 'A', 'a1').status).toBe('INVALID');
  });

  it('na reason required', () => {
    const o = calculateScore(pickerTemplate({ requireNaReason: true }), [na('a1', '  ')], opts);
    expect(o.issues).toContainEqual({
      code: 'NA_REASON_REQUIRED',
      sectionId: 'A',
      questionId: 'a1',
    });
  });

  it('required unanswered', () => {
    const answers = [rating('a1', 5), rating('a2', 4), rating('a3', 3), ...sectionBAnswers];
    const o = calculateScore(pickerTemplate(), answers, opts);
    expect(o.issues).toEqual([{ code: 'REQUIRED_UNANSWERED', sectionId: 'A', questionId: 'a4' }]);
  });

  it('required unanswered across whole section does not also report SECTION_ALL_NA', () => {
    const o = calculateScore(pickerTemplate(), sectionBAnswers, opts);
    expect(o.issues.map((i) => i.code)).not.toContain('SECTION_ALL_NA');
    expect(o.issues.filter((i) => i.code === 'REQUIRED_UNANSWERED')).toHaveLength(4);
  });

  it('optional exclude', () => {
    const answers = [rating('a1', 5), rating('a2', 4), rating('a3', 3), ...sectionBAnswers];
    const o = calculateScore(pickerTemplate({ isRequired: false }), answers, opts);
    expect(o.issues).toEqual([]);
    expect(questionOf(o, 'A', 'a4').status).toBe('UNANSWERED_EXCLUDED');
    expect(sectionOf(o, 'A').rawScore).toBe('90.0000');
  });

  it('optional zero', () => {
    const answers = [rating('a1', 5), rating('a2', 4), rating('a3', 3), ...sectionBAnswers];
    const o = calculateScore(
      pickerTemplate({ isRequired: false, unansweredPolicy: 'ZERO' }),
      answers,
      opts,
    );
    expect(o.issues).toEqual([]);
    expect(questionOf(o, 'A', 'a4')).toMatchObject({
      status: 'UNANSWERED_ZERO',
      normalized: '0.0000',
      effectiveWeight: '25.0000',
    });
    expect(sectionOf(o, 'A').rawScore).toBe('67.5000');
  });

  it('optional zero whole section', () => {
    const o = calculateScore(
      pickerTemplate({ isRequired: false, unansweredPolicy: 'ZERO' }),
      sectionBAnswers,
      opts,
    );
    expect(o.issues).toEqual([]);
    expect(sectionOf(o, 'A').rawScore).toBe('0.0000');
    expect(o.result.final).toBe('65.80');
  });

  it.each(['abc', '1e3', '11', '-1', '5.'])('numeric invalid %j is rejected, not clamped', (v) => {
    const answers: Answer[] = [
      ...sectionBAnswers.filter((a) => a.questionId !== 'b6'),
      { questionId: 'b6', numericValue: v },
    ];
    const o = calculateScore(pickerTemplate(), answers, opts);
    expect(o.issues).toContainEqual({ code: 'INVALID_ANSWER', sectionId: 'B', questionId: 'b6' });
    expect(questionOf(o, 'B', 'b6')).toMatchObject({ status: 'INVALID', actual: null });
  });

  it('numeric empty string counts as unanswered, not invalid', () => {
    const answers: Answer[] = [
      ...sectionBAnswers.filter((a) => a.questionId !== 'b6'),
      { questionId: 'b6', numericValue: '' },
    ];
    const o = calculateScore(pickerTemplate(), answers, opts);
    expect(o.issues.filter((i) => i.sectionId === 'B')).toEqual([
      { code: 'REQUIRED_UNANSWERED', sectionId: 'B', questionId: 'b6' },
    ]);
  });

  it('unknown option id', () => {
    const o = calculateScore(pickerTemplate(), [{ questionId: 'a1', optionId: 'nope' }], opts);
    expect(o.issues).toContainEqual({ code: 'INVALID_ANSWER', sectionId: 'A', questionId: 'a1' });
  });

  it('text question not scored', () => {
    const t = pickerTemplate({}, [section('C', '0', [question('c1', 'TEXT', '0')])]);
    const answers = [
      rating('a1', 5),
      rating('a2', 4),
      rating('a3', 3),
      rating('a4', 3),
      ...sectionBAnswers,
    ];
    const o = calculateScore(t, answers, opts);
    expect(o.issues).toEqual([{ code: 'REQUIRED_UNANSWERED', sectionId: 'C', questionId: 'c1' }]);
    expect(sectionOf(o, 'C')).toMatchObject({ scored: false, rawScore: null });
    expect(questionOf(o, 'C', 'c1').status).toBe('NOT_SCORED');
    expect(o.result.final).toBe('92.05');
  });

  it('whitespace-only text answer counts as unanswered', () => {
    const t = pickerTemplate({}, [section('C', '0', [question('c1', 'TEXT', '0')])]);
    const o = calculateScore(t, [{ questionId: 'c1', textValue: '   ' }], opts);
    expect(o.issues).toContainEqual({
      code: 'REQUIRED_UNANSWERED',
      sectionId: 'C',
      questionId: 'c1',
    });
  });

  it('comment required', () => {
    const o = calculateScore(pickerTemplate({ requireComment: true }), [rating('a1', 5)], opts);
    expect(o.issues).toContainEqual({ code: 'COMMENT_REQUIRED', sectionId: 'A', questionId: 'a1' });
  });

  it('final rounding half up', () => {
    const t = {
      sections: [
        section('S', '100', [
          question('n', 'NUMERIC', '100', { numeric: { min: '0', max: '200' } }),
        ]),
      ],
    };
    const o = calculateScore(t, [{ questionId: 'n', numericValue: '189.99' }], opts);
    expect(o.result.finalRaw).toBe('94.9950000000');
    expect(o.result.final).toBe('95.00');
  });

  it('respects configured precision', () => {
    const t = {
      sections: [
        section('S', '100', [question('n', 'NUMERIC', '100', { numeric: { min: '0', max: '3' } })]),
      ],
    };
    const o = calculateScore(t, [{ questionId: 'n', numericValue: '2' }], { precision: 0 });
    expect(o.result.final).toBe('67');
  });

  it('unknown question', () => {
    const o = calculateScore(pickerTemplate(), [rating('zzz', 1)], opts);
    expect(o.issues).toContainEqual({ code: 'UNKNOWN_QUESTION', questionId: 'zzz' });
  });

  it('no counted sections yields null final', () => {
    const o = calculateScore(pickerTemplate(), [], opts);
    expect(o.result.final).toBeNull();
    expect(o.result.finalRaw).toBeNull();
  });

  it('section with N/A plus unanswered optional-exclude has no counted question and blocks', () => {
    const t = pickerTemplate({ isRequired: false });
    const answers = [na('a1'), na('a2'), ...sectionBAnswers];
    const o = calculateScore(t, answers, opts);
    expect(o.issues).toContainEqual({ code: 'SECTION_ALL_NA', sectionId: 'A' });
  });

  it('all-optional template with no answers can never be submittable without a score', () => {
    const t = {
      sections: [section('S', '100', [question('q', 'RATING', '100', { isRequired: false })])],
    };
    const o = calculateScore(t, [], opts);
    expect(o.result.final).toBeNull();
    expect(o.issues).toContainEqual({ code: 'SECTION_ALL_NA', sectionId: 'S' });
  });

  it('required text question cannot be skipped with isNa when N/A is not allowed', () => {
    const t = pickerTemplate({}, [
      section('C', '0', [question('c1', 'TEXT', '0', { allowNa: false })]),
    ]);
    const o = calculateScore(t, [{ questionId: 'c1', isNa: true }], opts);
    expect(o.issues).toContainEqual({ code: 'NA_NOT_ALLOWED', sectionId: 'C', questionId: 'c1' });
  });

  it('text question marked N/A still needs a reason when configured', () => {
    const t = pickerTemplate({}, [
      section('C', '0', [question('c1', 'TEXT', '0', { requireNaReason: true })]),
    ]);
    const o = calculateScore(t, [{ questionId: 'c1', isNa: true }], opts);
    expect(o.issues).toContainEqual({
      code: 'NA_REASON_REQUIRED',
      sectionId: 'C',
      questionId: 'c1',
    });
  });

  it('numeric answer with more than 4 decimal places is rejected, not rounded on storage', () => {
    const answers: Answer[] = [
      ...sectionBAnswers.filter((a) => a.questionId !== 'b6'),
      { questionId: 'b6', numericValue: '7.12345' },
    ];
    const o = calculateScore(pickerTemplate(), answers, opts);
    expect(o.issues).toContainEqual({ code: 'INVALID_ANSWER', sectionId: 'B', questionId: 'b6' });
  });

  it('numeric answer with exactly 4 decimal places is accepted', () => {
    const answers: Answer[] = [
      ...sectionBAnswers.filter((a) => a.questionId !== 'b6'),
      { questionId: 'b6', numericValue: '7.1234' },
    ];
    const o = calculateScore(pickerTemplate(), answers, opts);
    expect(o.issues.filter((i) => i.questionId === 'b6')).toEqual([]);
  });
});
