import { describe, expect, it } from 'vitest';
import { issueText } from '@/modules/questions/preview';
import { previewTemplate } from '@/modules/templates/preview';
import { pickerTemplate, rating } from './fixtures';

const ratingIds = ['c1', 'c2', 'c3', 'c4', 'f1', 'f2', 'f4', 'f5', 'f6'];
const allTop = () => ({
  ...Object.fromEntries(ratingIds.map((id) => [id, { optionId: `${id}-r5` }])),
  f3: { booleanValue: true },
});

describe('previewTemplate', () => {
  it('scores the §4.6 template with the real engine: everything top → 100.00', () => {
    const r = previewTemplate(pickerTemplate(), allTop())!;
    expect(r.final).toBe('100.00');
    expect(r.sections.map((s) => [s.id, s.status, s.score])).toEqual([
      ['s1', 'SCORED', '100.00'],
      ['s2', 'SCORED', '100.00'],
      ['s3', 'NOT_SCORED', null],
    ]);
    expect(r.issues).toEqual([]);
  });

  it('weights sections 30/70: common at level 3 (80) and functional top → 94.00', () => {
    const answers = {
      ...allTop(),
      ...Object.fromEntries(['c1', 'c2', 'c3', 'c4'].map((id) => [id, { optionId: `${id}-r3` }])),
    };
    expect(previewTemplate(pickerTemplate(), answers)!.final).toBe('94.00');
  });

  it('a section where every answer is N/A is ALL_NA with the Thai SECTION_ALL_NA message (Review Focus 4)', () => {
    const answers = {
      ...allTop(),
      ...Object.fromEntries(['f1', 'f2', 'f3', 'f4', 'f5', 'f6'].map((id) => [id, { isNa: true }])),
    };
    const r = previewTemplate(pickerTemplate({ allowNa: true }), answers)!;
    expect(r.sections[1]).toMatchObject({ id: 's2', status: 'ALL_NA', score: null });
    expect(r.issues).toContainEqual({ sectionId: 's2', message: issueText('SECTION_ALL_NA') });
    expect(issueText('SECTION_ALL_NA')).toBe('ทุกข้อใน Section นี้เป็น N/A — ต้องมีอย่างน้อย 1 ข้อที่ประเมินได้');
  });

  it('reports a required question left blank against that question', () => {
    const answers: Record<string, object> = allTop();
    delete answers.c2;
    expect(previewTemplate(pickerTemplate(), answers)!.issues).toContainEqual({
      questionId: 'c2',
      message: 'คำถามนี้ต้องตอบ',
    });
  });

  it('returns null while the weights do not add up', () => {
    const v = { sections: [{ id: 's', weight: '100', questions: [rating('a', '50')] }] };
    expect(previewTemplate(v, {})).toBeNull();
  });
});
