import { describe, expect, it } from 'vitest';
import { assertScorableDefinition, questionDefinitionSchema } from '@/modules/questions/definition';
import { toScoringQuestion } from '@/modules/questions/mapping';

const levels = (scores: string[]) =>
  scores.map((score, i) => ({ valueLabel: String(i), description: null, score }));

describe('questionDefinitionSchema', () => {
  it('accepts an 11-level 0–10 rating scale with unordered scores', () => {
    const r = questionDefinitionSchema.safeParse({
      type: 'RATING',
      options: levels(['0', '10', '5', '20', '30', '40', '50', '60', '70', '80', '100']),
    });
    expect(r.success).toBe(true);
  });

  it('reports duplicate labels (ignoring case and spaces) on the duplicate row', () => {
    const r = questionDefinitionSchema.safeParse({
      type: 'RATING',
      options: [
        { valueLabel: '3', description: null, score: '50' },
        { valueLabel: ' 3 ', description: null, score: '80' },
      ],
    });
    expect(r.success).toBe(false);
    expect(r.error!.issues.map((i) => i.path.join('.'))).toContain('options.1.valueLabel');
  });

  it.each([[levels(['100'])], [levels(Array.from({ length: 21 }, () => '1'))]])(
    'rejects %# option counts',
    (options) => {
      expect(questionDefinitionSchema.safeParse({ type: 'SINGLE_CHOICE', options }).success).toBe(
        false,
      );
    },
  );

  it.each(['-1', '1e3', '1.23456', 'abc', '10000'])('rejects score %j', (score) => {
    expect(
      questionDefinitionSchema.safeParse({ type: 'RATING', options: levels(['10', score]) })
        .success,
    ).toBe(false);
  });

  it('drops options sent for a numeric question and config sent for text', () => {
    const n = questionDefinitionSchema.parse({
      type: 'NUMERIC',
      options: levels(['1', '2']),
      config: { min: '0', max: '10' },
    });
    expect(n).toEqual({ type: 'NUMERIC', options: [], config: { min: '0', max: '10' } });
    const t = questionDefinitionSchema.parse({ type: 'TEXT', config: { min: '1' } });
    expect(t).toEqual({ type: 'TEXT', options: [], config: {} });
  });

  it('requires yes/no scores', () => {
    expect(
      questionDefinitionSchema.safeParse({ type: 'YES_NO', config: { noScore: '0' } }).success,
    ).toBe(false);
  });
});

describe('assertScorableDefinition', () => {
  it('rejects a scale with no positive score', () => {
    expect(() =>
      assertScorableDefinition({ type: 'RATING', options: levels(['0', '0']), config: {} }),
    ).toThrow(expect.objectContaining({ code: 'VALIDATION' }));
  });

  it('rejects an inverted numeric range with a Thai message', () => {
    expect(() =>
      assertScorableDefinition({ type: 'NUMERIC', options: [], config: { min: '10', max: '5' } }),
    ).toThrow(/ค่าต่ำสุด/);
  });
});

describe('toScoringQuestion', () => {
  it('maps a numeric question with default weight 100', () => {
    const q = toScoringQuestion({
      id: 'n',
      type: 'NUMERIC',
      config: { min: '0', max: '10' },
      options: [],
      isRequired: true,
      unansweredPolicy: 'EXCLUDE',
      allowNa: false,
      requireNaReason: false,
      requireComment: false,
    });
    expect(q).toMatchObject({
      id: 'n',
      type: 'NUMERIC',
      weight: '100',
      numeric: { min: '0', max: '10' },
    });
  });

  it('maps option scores to strings', () => {
    const q = toScoringQuestion(
      {
        id: 'r',
        type: 'RATING',
        config: {},
        options: [
          { id: 'o1', score: '20' },
          { id: 'o2', score: '100' },
        ],
        isRequired: true,
        unansweredPolicy: 'EXCLUDE',
        allowNa: true,
        requireNaReason: false,
        requireComment: false,
      },
      '25',
    );
    expect(q).toMatchObject({
      weight: '25',
      options: [
        { id: 'o1', score: '20' },
        { id: 'o2', score: '100' },
      ],
    });
  });
});
