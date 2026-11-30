import { describe, expect, it } from 'vitest';
import { validateTemplate } from '@/modules/scoring';
import { pickerTemplate, question, section } from './fixtures';

const single = (...qs: ReturnType<typeof question>[]) => ({ sections: [section('S', '100', qs)] });

describe('validateTemplate', () => {
  it('accepts the picker example from the spec', () => {
    expect(validateTemplate(pickerTemplate())).toEqual([]);
  });

  it('rejects 33.33 x3 and reports the actual total', () => {
    const t = single(...['a', 'b', 'c'].map((id) => question(id, 'RATING', '33.33')));
    expect(validateTemplate(t)).toEqual([
      { code: 'QUESTION_WEIGHT_SUM', sectionId: 'S', actual: '99.9900' },
    ]);
  });

  it('accepts 33.33 + 33.33 + 33.34', () => {
    const t = single(
      question('a', 'RATING', '33.33'),
      question('b', 'RATING', '33.33'),
      question('c', 'RATING', '33.34'),
    );
    expect(validateTemplate(t)).toEqual([]);
  });

  it('rejects section weights not summing to 100', () => {
    const t = pickerTemplate();
    t.sections[1]!.weight = '60';
    expect(validateTemplate(t)).toEqual([{ code: 'SECTION_WEIGHT_SUM', actual: '90.0000' }]);
  });

  it('rejects a rating question whose options all score 0', () => {
    const q = question('a', 'RATING', '100', {
      options: [
        { id: 'x', score: '0' },
        { id: 'y', score: '0' },
      ],
    });
    expect(validateTemplate(single(q))).toContainEqual({
      code: 'MAX_SCORE_NOT_POSITIVE',
      sectionId: 'S',
      questionId: 'a',
    });
  });

  it('rejects yes/no scored 0/0', () => {
    const q = question('a', 'YES_NO', '100', { yesNo: { yesScore: '0', noScore: '0' } });
    expect(validateTemplate(single(q))).toContainEqual({
      code: 'MAX_SCORE_NOT_POSITIVE',
      sectionId: 'S',
      questionId: 'a',
    });
  });

  it('rejects a text-only section with weight', () => {
    const t = pickerTemplate({}, [section('C', '10', [question('c1', 'TEXT', '0')])]);
    expect(validateTemplate(t)).toContainEqual({ code: 'TEXT_SECTION_HAS_WEIGHT', sectionId: 'C' });
  });

  it('accepts a text-only section with weight 0', () => {
    const t = pickerTemplate({}, [section('C', '0', [question('c1', 'TEXT', '0')])]);
    expect(validateTemplate(t)).toEqual([]);
  });

  it('rejects a text question with weight', () => {
    const t = pickerTemplate({}, [section('C', '0', [question('c1', 'TEXT', '5')])]);
    expect(validateTemplate(t)).toContainEqual({
      code: 'TEXT_QUESTION_HAS_WEIGHT',
      sectionId: 'C',
      questionId: 'c1',
    });
  });

  it('rejects a template with only text questions', () => {
    const t = { sections: [section('C', '0', [question('c1', 'TEXT', '0')])] };
    expect(validateTemplate(t)).toContainEqual({ code: 'NO_SCORED_SECTION' });
  });

  it('rejects a template with no sections and an empty section', () => {
    expect(validateTemplate({ sections: [] })).toEqual([{ code: 'NO_SECTIONS' }]);
    const t = pickerTemplate({}, [section('E', '0', [])]);
    expect(validateTemplate(t)).toContainEqual({ code: 'EMPTY_SECTION', sectionId: 'E' });
  });

  it('rejects numeric min >= max and negative min', () => {
    const q = question('a', 'NUMERIC', '100', { numeric: { min: '10', max: '5' } });
    expect(validateTemplate(single(q))).toContainEqual({
      code: 'NUMERIC_RANGE_INVALID',
      sectionId: 'S',
      questionId: 'a',
    });
    const neg = question('a', 'NUMERIC', '100', { numeric: { min: '-1', max: '5' } });
    expect(validateTemplate(single(neg))).toContainEqual({
      code: 'NUMERIC_RANGE_INVALID',
      sectionId: 'S',
      questionId: 'a',
    });
  });

  it('rejects zero or >100 weight on a scored question', () => {
    const t = single(question('a', 'RATING', '100'), question('b', 'RATING', '0'));
    expect(validateTemplate(t)).toContainEqual({
      code: 'WEIGHT_OUT_OF_RANGE',
      sectionId: 'S',
      questionId: 'b',
    });
    const over = single(question('a', 'RATING', '101'));
    expect(validateTemplate(over)).toContainEqual({
      code: 'WEIGHT_OUT_OF_RANGE',
      sectionId: 'S',
      questionId: 'a',
    });
  });

  it('rejects a rating question with fewer than 2 options', () => {
    const q = question('a', 'RATING', '100', { options: [{ id: 'x', score: '5' }] });
    expect(validateTemplate(single(q))).toContainEqual({
      code: 'OPTIONS_REQUIRED',
      sectionId: 'S',
      questionId: 'a',
    });
  });

  it('rejects negative and duplicate option entries', () => {
    const q = question('a', 'SINGLE_CHOICE', '100', {
      options: [
        { id: 'x', score: '-5' },
        { id: 'x', score: '10' },
      ],
    });
    const issues = validateTemplate(single(q));
    expect(issues).toContainEqual({ code: 'NEGATIVE_SCORE', sectionId: 'S', questionId: 'a' });
    expect(issues).toContainEqual({ code: 'DUPLICATE_OPTION_ID', sectionId: 'S', questionId: 'a' });
  });

  it('rejects a scored section with weight 0', () => {
    const t = pickerTemplate();
    t.sections[0]!.weight = '0';
    t.sections[1]!.weight = '100';
    expect(validateTemplate(t)).toContainEqual({ code: 'WEIGHT_OUT_OF_RANGE', sectionId: 'A' });
  });
});
