import { describe, expect, it } from 'vitest';
import { validateTemplate, type TemplateIssueCode } from '@/modules/scoring';
import { templateIssueText } from '@/modules/templates/issues';
import { toScoringTemplate, weightSums } from '@/modules/templates/mapping';
import { pickerTemplate, rating, text } from './fixtures';

describe('toScoringTemplate', () => {
  it('maps the §4.6 picker template into a valid scoring template', () => {
    const t = toScoringTemplate(pickerTemplate());
    expect(validateTemplate(t)).toEqual([]);
    expect(t.sections[1]!.questions[2]).toMatchObject({
      type: 'YES_NO',
      weight: '15',
      yesNo: { yesScore: '100', noScore: '0' },
    });
  });

  it('three questions at 33.3333 sum to 99.9999 and fail QUESTION_WEIGHT_SUM', () => {
    const v = {
      sections: [
        { id: 's', weight: '100', questions: ['a', 'b', 'c'].map((id) => rating(id, '33.3333')) },
      ],
    };
    expect(weightSums(v)).toEqual({
      sections: [{ id: 's', questionSum: '99.9999', scored: true }],
      sectionSum: '100.0000',
    });
    expect(validateTemplate(toScoringTemplate(v)).map((i) => i.code)).toContain(
      'QUESTION_WEIGHT_SUM',
    );
  });

  it('a TEXT-only section is not scored and not counted in the section sum', () => {
    const sums = weightSums(pickerTemplate());
    expect(sums.sections[2]).toEqual({ id: 's3', questionSum: '0.0000', scored: false });
    expect(sums.sectionSum).toBe('100.0000');
  });

  it('leaves a TEXT-only section out of the section sum even when it has weight', () => {
    const v = { sections: [{ id: 's', weight: '10', questions: [text('t')] }] };
    expect(weightSums(v).sectionSum).toBe('0.0000');
  });
});

const ALL: TemplateIssueCode[] = [
  'NO_SECTIONS',
  'NO_SCORED_SECTION',
  'EMPTY_SECTION',
  'SECTION_WEIGHT_SUM',
  'QUESTION_WEIGHT_SUM',
  'WEIGHT_OUT_OF_RANGE',
  'TEXT_SECTION_HAS_WEIGHT',
  'TEXT_QUESTION_HAS_WEIGHT',
  'MAX_SCORE_NOT_POSITIVE',
  'OPTIONS_REQUIRED',
  'DUPLICATE_OPTION_ID',
  'NUMERIC_RANGE_INVALID',
  'NEGATIVE_SCORE',
];
const names = {
  sections: new Map([['s1', 'Common Competency']]),
  questions: new Map([['q1', 'ความรับผิดชอบ']]),
};

describe('templateIssueText', () => {
  it('section weight sum names the current total', () => {
    expect(templateIssueText({ code: 'SECTION_WEIGHT_SUM', actual: '90.0000' }, names)).toBe(
      'น้ำหนักรวมของทุก Section ต้องเท่ากับ 100 (ตอนนี้ 90)',
    );
  });

  it('question weight sum names the section and total', () => {
    const t = templateIssueText(
      { code: 'QUESTION_WEIGHT_SUM', sectionId: 's1', actual: '99.9999' },
      names,
    );
    expect(t).toContain('Common Competency');
    expect(t).toContain('99.9999');
  });

  it.each(ALL)('%s has a Thai message without the raw code', (code) => {
    const t = templateIssueText({ code, sectionId: 's1', questionId: 'q1', actual: '0' }, names);
    expect(t).not.toContain(code);
    expect(t).toMatch(/[ก-๙]/);
  });

  it('question-level issues name the question', () => {
    expect(
      templateIssueText(
        { code: 'MAX_SCORE_NOT_POSITIVE', sectionId: 's1', questionId: 'q1' },
        names,
      ),
    ).toContain('ความรับผิดชอบ');
  });
});
