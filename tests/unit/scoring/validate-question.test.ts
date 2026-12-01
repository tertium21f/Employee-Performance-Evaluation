import { describe, expect, it } from 'vitest';
import { validateQuestionDefinition, validateTemplate } from '@/modules/scoring';
import { pickerTemplate, question } from './fixtures';

describe('validateQuestionDefinition', () => {
  it('accepts a normal rating question', () => {
    expect(validateQuestionDefinition(question('q', 'RATING', '100'))).toEqual([]);
  });

  it('rejects a rating scale where every level scores 0', () => {
    const q = question('q', 'RATING', '100', {
      options: [
        { id: 'a', score: '0' },
        { id: 'b', score: '0' },
      ],
    });
    expect(validateQuestionDefinition(q)).toEqual(['MAX_SCORE_NOT_POSITIVE']);
  });

  it('rejects an inverted numeric range', () => {
    const q = question('q', 'NUMERIC', '100', { numeric: { min: '10', max: '5' } });
    expect(validateQuestionDefinition(q)).toContain('NUMERIC_RANGE_INVALID');
  });

  it('text questions have nothing to validate', () => {
    expect(validateQuestionDefinition(question('q', 'TEXT', '0'))).toEqual([]);
  });

  it('validateTemplate behaviour is unchanged', () => {
    expect(validateTemplate(pickerTemplate())).toEqual([]);
  });
});
