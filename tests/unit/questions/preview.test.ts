import { describe, expect, it } from 'vitest';
import { previewAnswer } from '@/modules/questions/preview';
import { question } from '../scoring/fixtures';

describe('previewAnswer', () => {
  it('uses the mapped score of the chosen rating level', () => {
    const r = previewAnswer(question('q', 'RATING', '100'), { optionId: 'q-r3' });
    expect(r).toMatchObject({
      status: 'COUNTED',
      actual: '80.0000',
      max: '100.0000',
      normalized: '80.0000',
      issues: [],
    });
  });

  it('accepts decimal numeric answers', () => {
    expect(
      previewAnswer(question('n', 'NUMERIC', '100'), { numericValue: '7.5' })!.normalized,
    ).toBe('75.0000');
  });

  it.each(['11', 'abc'])('rejects numeric %j without clamping', (v) => {
    const r = previewAnswer(question('n', 'NUMERIC', '100'), { numericValue: v });
    expect(r).toMatchObject({ status: 'INVALID', actual: null });
    expect(r!.issues).toContain('INVALID_ANSWER');
  });

  it('reports a required question left blank', () => {
    expect(previewAnswer(question('n', 'NUMERIC', '100'), { numericValue: '' })!.issues).toContain(
      'REQUIRED_UNANSWERED',
    );
  });

  it('reports N/A when it is not allowed', () => {
    const r = previewAnswer(question('q', 'RATING', '100', { allowNa: false }), { isNa: true });
    expect(r!.issues).toContain('NA_NOT_ALLOWED');
  });

  it('text questions are not scored', () => {
    expect(previewAnswer(question('t', 'TEXT', '0'), { textValue: 'ดีมาก' })!.status).toBe(
      'NOT_SCORED',
    );
  });

  it.each([
    ['NUMERIC max cleared', { ...question('n', 'NUMERIC', '100'), numeric: { min: '0', max: '' } }],
    [
      'NUMERIC min garbage',
      { ...question('n', 'NUMERIC', '100'), numeric: { min: 'x', max: '10' } },
    ],
    [
      'YES_NO score cleared',
      { ...question('y', 'YES_NO', '100'), yesNo: { yesScore: '', noScore: '0' } },
    ],
    [
      'YES_NO score 9e',
      { ...question('y', 'YES_NO', '100'), yesNo: { yesScore: '9e', noScore: '0' } },
    ],
  ])('returns null instead of throwing for an incomplete definition (%s)', (_, q) => {
    expect(previewAnswer(q, {})).toBeNull();
    expect(previewAnswer(q, { numericValue: '5', booleanValue: true })).toBeNull();
  });

  it('returns null for a definition whose maximum score is zero', () => {
    const q = question('q', 'RATING', '100');
    expect(
      previewAnswer({ ...q, options: q.options!.map((o) => ({ ...o, score: '0' })) }, {}),
    ).toBeNull();
  });
});
