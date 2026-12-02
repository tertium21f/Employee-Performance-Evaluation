import { describe, expect, it } from 'vitest';
import { sectionOf, toDraftBody } from '@/modules/evaluations/form-state';
import { pickerTemplate } from '../templates/fixtures';

const summary = { strengths: 'ดี', improvements: '', developmentPlan: '', additionalComments: '' };

describe('toDraftBody', () => {
  it('sends values, N/A without values, and cleared answers as all-empty (so the server deletes them)', () => {
    const body = toDraftBody(
      {
        c1: { optionId: 'c1-r5', comment: 'ขยัน' },
        f3: { booleanValue: false },
        f1: { isNa: true, naReason: 'ไม่มีงาน', optionId: 'f1-r2' },
        f2: {},
        n1: { textValue: 'ข้อเสนอแนะ' },
      },
      summary,
      7,
    );
    expect(body.version).toBe(7);
    expect(body.summary).toEqual(summary);
    const byId = Object.fromEntries(body.answers.map((a) => [a.templateQuestionId, a]));
    expect(byId.c1).toEqual({
      templateQuestionId: 'c1',
      optionId: 'c1-r5',
      numericValue: null,
      booleanValue: null,
      textValue: null,
      isNa: false,
      naReason: null,
      comment: 'ขยัน',
    });
    expect(byId.f3).toMatchObject({ booleanValue: false, isNa: false });
    expect(byId.f1).toEqual({ templateQuestionId: 'f1', isNa: true, naReason: 'ไม่มีงาน' });
    expect(byId.f2).toEqual({
      templateQuestionId: 'f2',
      optionId: null,
      numericValue: null,
      booleanValue: null,
      textValue: null,
      isNa: false,
      naReason: null,
      comment: null,
    });
    expect(byId.n1).toMatchObject({ textValue: 'ข้อเสนอแนะ' });
  });

  it('keeps numeric answers as strings', () => {
    expect(toDraftBody({ q: { numericValue: '7.5' } }, summary, 1).answers[0]!.numericValue).toBe(
      '7.5',
    );
  });
});

describe('sectionOf', () => {
  it('finds the section of a question, or null', () => {
    expect(sectionOf(pickerTemplate(), 'f4')).toBe('s2');
    expect(sectionOf(pickerTemplate(), 'nope')).toBeNull();
  });
});
