import { describe, expect, it } from 'vitest';
import {
  assertFlags,
  flagIssues,
  normalizeFlags,
  type QuestionFlags,
} from '@/modules/questions/flags';

const base: QuestionFlags = {
  isRequired: false,
  unansweredPolicy: 'EXCLUDE',
  allowNa: false,
  requireNaReason: false,
  requireComment: false,
};

describe('question flags', () => {
  it('normalizes ZERO back to EXCLUDE once the question becomes required', () => {
    expect(
      normalizeFlags({ ...base, unansweredPolicy: 'ZERO', isRequired: true }, 'RATING')
        .unansweredPolicy,
    ).toBe('EXCLUDE');
  });

  it('turns off requireComment and ZERO for TEXT questions', () => {
    const f = normalizeFlags({ ...base, unansweredPolicy: 'ZERO', requireComment: true }, 'TEXT');
    expect(f).toMatchObject({ unansweredPolicy: 'EXCLUDE', requireComment: false });
  });

  it('turns off requireNaReason when N/A is not allowed', () => {
    expect(normalizeFlags({ ...base, requireNaReason: true }, 'RATING').requireNaReason).toBe(
      false,
    );
  });

  it('reports conflicting flags by name', () => {
    expect(Object.keys(flagIssues({ ...base, requireNaReason: true }, 'RATING'))).toEqual([
      'requireNaReason',
    ]);
    expect(flagIssues({ ...base, allowNa: true, requireNaReason: true }, 'RATING')).toEqual({});
  });

  it('throws VALIDATION with prefixed detail keys', () => {
    try {
      assertFlags(
        { ...base, isRequired: true, unansweredPolicy: 'ZERO', type: 'RATING' },
        'sections.0.questions.1.',
      );
      expect.unreachable();
    } catch (e) {
      expect(e).toMatchObject({
        code: 'VALIDATION',
        details: { 'sections.0.questions.1.unansweredPolicy': expect.any(Array) },
      });
    }
  });
});
