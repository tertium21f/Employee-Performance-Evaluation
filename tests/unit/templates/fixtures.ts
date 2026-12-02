import type { VersionSnapshot } from '@/modules/templates/mapping';

type Q = VersionSnapshot['sections'][number]['questions'][number];

export const rating = (id: string, weight: string, o: Partial<Q> = {}): Q => ({
  id,
  type: 'RATING',
  config: {},
  options: ['20', '50', '80', '90', '100'].map((score, i) => ({ id: `${id}-r${i + 1}`, score })),
  isRequired: true,
  unansweredPolicy: 'EXCLUDE',
  allowNa: false,
  requireNaReason: false,
  requireComment: false,
  weight,
  ...o,
});
export const yesNo = (id: string, weight: string): Q => ({
  ...rating(id, weight),
  type: 'YES_NO',
  options: [],
  config: { yesScore: '100', noScore: '0' },
});
export const text = (id: string): Q => ({
  ...rating(id, '0'),
  type: 'TEXT',
  options: [],
  isRequired: false,
});

/** Requirements §4.6 "แบบประเมินพนักงานจัดสินค้า" */
export const pickerTemplate = (o: { allowNa?: boolean } = {}): VersionSnapshot => ({
  sections: [
    { id: 's1', weight: '30', questions: ['c1', 'c2', 'c3', 'c4'].map((id) => rating(id, '25')) },
    {
      id: 's2',
      weight: '70',
      questions: [
        rating('f1', '20', { allowNa: o.allowNa ?? false }),
        rating('f2', '20', { allowNa: o.allowNa ?? false }),
        { ...yesNo('f3', '15'), allowNa: o.allowNa ?? false },
        rating('f4', '15', { allowNa: o.allowNa ?? false }),
        rating('f5', '15', { allowNa: o.allowNa ?? false }),
        rating('f6', '15', { allowNa: o.allowNa ?? false }),
      ],
    },
    { id: 's3', weight: '0', questions: [text('n1')] },
  ],
});
