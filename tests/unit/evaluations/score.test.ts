import { describe, expect, it } from 'vitest';
import { DEFAULT_GRADING_ITEMS } from '@/modules/grading';
import { answeredCount, scoreEvaluation } from '@/modules/evaluations/score';
import { pickerTemplate, rating } from '../templates/fixtures';

const ratings = ['c1', 'c2', 'c3', 'c4', 'f1', 'f2', 'f4', 'f5', 'f6'];
const top = () => ({
  ...Object.fromEntries(ratings.map((id) => [id, { optionId: `${id}-r5` }])),
  f3: { booleanValue: true },
});
const opts = { precision: 2, gradeItems: DEFAULT_GRADING_ITEMS };

describe('scoreEvaluation', () => {
  it('everything top → 100.00 and A+', () => {
    const r = scoreEvaluation(pickerTemplate(), top(), opts);
    expect(r).toMatchObject({ ok: true, final: '100.00', grade: { code: 'A+' }, issues: [] });
    expect(r.sections.map((s) => [s.sectionId, s.rawScore])).toEqual([
      ['s1', '100.0000'],
      ['s2', '100.0000'],
      ['s3', null],
    ]);
  });

  it('common at level 3 → 94.00 and A; precision 0 → 94', () => {
    const answers = {
      ...top(),
      ...Object.fromEntries(['c1', 'c2', 'c3', 'c4'].map((id) => [id, { optionId: `${id}-r3` }])),
    };
    expect(scoreEvaluation(pickerTemplate(), answers, opts)).toMatchObject({
      final: '94.00',
      grade: { code: 'A' },
    });
    expect(scoreEvaluation(pickerTemplate(), answers, { ...opts, precision: 0 }).final).toBe('94');
  });

  it('a section that is all N/A blocks with a Thai SECTION_ALL_NA message', () => {
    const answers = {
      ...top(),
      ...Object.fromEntries(['f1', 'f2', 'f3', 'f4', 'f5', 'f6'].map((id) => [id, { isNa: true }])),
    };
    const r = scoreEvaluation(pickerTemplate({ allowNa: true }), answers, opts);
    expect(r.ok).toBe(false);
    expect(r.issues).toContainEqual(
      expect.objectContaining({
        code: 'SECTION_ALL_NA',
        sectionId: 's2',
        message: expect.stringMatching(/[ก-๙]/),
      }),
    );
  });

  it('a required question left blank is reported against that question', () => {
    const answers: Record<string, object> = top();
    delete answers.c2;
    const r = scoreEvaluation(pickerTemplate(), answers, opts);
    expect(r.ok).toBe(false);
    expect(r.issues).toContainEqual(
      expect.objectContaining({ code: 'REQUIRED_UNANSWERED', questionId: 'c2' }),
    );
  });

  it('without a grading scale there is no grade', () => {
    expect(
      scoreEvaluation(pickerTemplate(), top(), { precision: 2, gradeItems: null }).grade,
    ).toBeNull();
  });
});

describe('answeredCount', () => {
  it('counts N/A as answered and only required questions as left', () => {
    const v = {
      sections: [
        {
          id: 's',
          weight: '100',
          questions: [rating('a', '50'), rating('b', '50', { isRequired: false })],
        },
      ],
    };
    expect(answeredCount(v, {})).toEqual({ answered: 0, total: 2, requiredLeft: 1 });
    expect(answeredCount(v, { a: { isNa: true } })).toEqual({
      answered: 1,
      total: 2,
      requiredLeft: 0,
    });
    expect(answeredCount(v, { b: { optionId: 'b-r1' } })).toEqual({
      answered: 1,
      total: 2,
      requiredLeft: 1,
    });
  });
});
