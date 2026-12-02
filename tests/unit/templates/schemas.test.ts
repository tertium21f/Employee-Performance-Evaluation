import { describe, expect, it } from 'vitest';
import { draftContentSchema, weightString } from '@/modules/templates/schemas';

const uuid = '0190a0b0-0000-7000-8000-000000000001';
const q = (o: Record<string, unknown> = {}) => ({
  sourceQuestionId: uuid,
  weight: '25',
  isRequired: true,
  unansweredPolicy: 'EXCLUDE',
  allowNa: false,
  requireNaReason: false,
  requireComment: false,
  ...o,
});
const content = (sections: unknown[]) => ({ version: 1, name: 'แบบประเมิน', sections });

describe('weightString', () => {
  it.each(['0', '33.3333', '100'])('accepts %s', (v) =>
    expect(weightString.safeParse(v).success).toBe(true),
  );
  it.each(['100.0001', '33.33333', '-1', '1e2', '', '101'])('rejects %j', (v) =>
    expect(weightString.safeParse(v).success).toBe(false),
  );
});

describe('draftContentSchema', () => {
  it('accepts an empty draft', () => {
    expect(draftContentSchema.safeParse(content([])).success).toBe(true);
  });

  it('requires either id or sourceQuestionId on a question', () => {
    const r = draftContentSchema.safeParse(
      content([{ title: 'A', weight: '100', questions: [q({ sourceQuestionId: undefined })] }]),
    );
    expect(r.success).toBe(false);
    expect(r.error!.issues.some((i) => i.path.join('.') === 'sections.0.questions.0')).toBe(true);
  });

  it('rejects more than 20 sections', () => {
    const s = Array.from({ length: 21 }, (_, i) => ({
      title: `S${i}`,
      weight: '0',
      questions: [],
    }));
    expect(draftContentSchema.safeParse(content(s)).success).toBe(false);
  });

  it('rejects more than 200 questions in total', () => {
    const s = Array.from({ length: 3 }, (_, i) => ({
      title: `S${i}`,
      weight: '0',
      questions: Array.from({ length: i === 2 ? 1 : 100 }, () => q()),
    }));
    expect(draftContentSchema.safeParse(content(s)).success).toBe(false);
    expect(draftContentSchema.safeParse(content(s.slice(0, 2))).success).toBe(true);
  });

  it('trims titles and turns blank optional text into null', () => {
    const r = draftContentSchema.parse({
      ...content([{ title: '  A  ', description: '  ', weight: '100', questions: [] }]),
      description: '',
    });
    expect(r.sections[0]!).toMatchObject({ title: 'A', description: null });
    expect(r.description).toBeNull();
  });
});
