import { describe, expect, it } from 'vitest';
import { actualScoreOf, maxScoreOf } from '@/modules/scoring/question-score';
import { question } from './fixtures';

describe('maxScoreOf', () => {
  it('uses the highest mapped rating score, not the rating level', () => {
    expect(maxScoreOf(question('q', 'RATING', '100'))?.toString()).toBe('100');
  });

  it('uses the highest single choice option score', () => {
    const q = question('q', 'SINGLE_CHOICE', '100', {
      options: [
        { id: 'x', score: '3' },
        { id: 'y', score: '7.5' },
      ],
    });
    expect(maxScoreOf(q)?.toString()).toBe('7.5');
  });

  it('uses max(yes, no) for yes/no', () => {
    const q = question('q', 'YES_NO', '100', { yesNo: { yesScore: '0', noScore: '5' } });
    expect(maxScoreOf(q)?.toString()).toBe('5');
  });

  it('uses numeric max', () => {
    expect(maxScoreOf(question('q', 'NUMERIC', '100'))?.toString()).toBe('10');
  });

  it('returns null for text', () => {
    expect(maxScoreOf(question('q', 'TEXT', '0'))).toBeNull();
  });
});

describe('actualScoreOf', () => {
  it('maps a rating option to its configured score', () => {
    const r = actualScoreOf(question('q', 'RATING', '100'), { questionId: 'q', optionId: 'q-r3' });
    expect('value' in r && r.value.toString()).toBe('80');
  });

  it('uses noScore for a false yes/no answer', () => {
    const q = question('q', 'YES_NO', '100', { yesNo: { yesScore: '10', noScore: '4' } });
    const r = actualScoreOf(q, { questionId: 'q', booleanValue: false });
    expect('value' in r && r.value.toString()).toBe('4');
  });

  it('flags an unknown option id as invalid', () => {
    const r = actualScoreOf(question('q', 'RATING', '100'), { questionId: 'q', optionId: 'zzz' });
    expect(r).toEqual({ invalid: true });
  });
});
