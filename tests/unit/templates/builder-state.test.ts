import { describe, expect, it } from 'vitest';
import {
  builderReducer,
  fromVersion,
  isValidWeight,
  toContentBody,
  toSnapshot,
  type BankQuestionForBuilder,
  type BuilderState,
} from '@/modules/templates/builder-state';
import { publishIssues } from '@/modules/templates/issues';
import { weightSums } from '@/modules/templates/mapping';
import type { VersionDetail, VersionQuestion } from '@/modules/templates/versions';

const flags = {
  isRequired: true,
  unansweredPolicy: 'EXCLUDE' as const,
  allowNa: false,
  requireNaReason: false,
  requireComment: false,
};
const opts = (p: string) =>
  ['20', '50', '80', '90', '100'].map((score, i) => ({
    id: `${p}-o${i}`,
    valueLabel: String(i + 1),
    description: null,
    score,
  }));

const bank = (
  id: string,
  type: BankQuestionForBuilder['type'] = 'RATING',
): BankQuestionForBuilder => ({
  id,
  code: id.toUpperCase(),
  title: `คำถาม ${id}`,
  description: null,
  category: { id: 'c', name: 'Common' },
  type,
  config: {},
  options: type === 'RATING' ? opts(id) : [],
  revision: 3,
  ...flags,
});

const vq = (id: string, sortOrder: number, o: Partial<VersionQuestion> = {}): VersionQuestion => ({
  id,
  sortOrder,
  sourceQuestionId: `src-${id}`,
  sourceQuestionRevision: 1,
  currentRevision: 1,
  sourceActive: true,
  code: id.toUpperCase(),
  title: id,
  description: null,
  guidance: null,
  categoryName: 'Common',
  type: 'RATING',
  config: {},
  options: opts(id),
  weight: '50',
  ...flags,
  ...o,
});

const version: VersionDetail = {
  id: 'v',
  templateId: 't',
  templateCode: 'T',
  versionNo: 1,
  status: 'DRAFT',
  name: 'แบบประเมิน',
  description: null,
  evaluatorInstructions: null,
  publishedAt: null,
  publishedBy: null,
  version: 4,
  sections: [
    {
      id: 's1',
      sortOrder: 1,
      title: 'S1',
      description: null,
      weight: '60',
      questions: [vq('a', 1), vq('b', 2)],
    },
    {
      id: 's2',
      sortOrder: 2,
      title: 'S2',
      description: null,
      weight: '40',
      questions: [vq('c', 1, { weight: '100' })],
    },
  ],
};

const keyOf = (s: BuilderState, si: number, qi: number) => s.sections[si]!.questions[qi]!.key;

describe('builder state', () => {
  it('addQuestions skips questions already anywhere in the template', () => {
    const s = fromVersion(version);
    const next = builderReducer(s, {
      type: 'addQuestions',
      sectionKey: s.sections[1]!.key,
      questions: [bank('src-a'), bank('new')],
    });
    expect(next.sections[1]!.questions.map((q) => q.sourceQuestionId)).toEqual(['src-c', 'new']);
    expect(next.sections[1]!.questions[1]).toMatchObject({
      code: 'NEW',
      sourceQuestionRevision: 3,
      weight: '0',
      guidance: null,
    });
    expect(next.sections[1]!.questions[1]!.id).toBeUndefined();
  });

  it('moveQuestion across sections keeps the snapshot and id', () => {
    const s = fromVersion(version);
    const next = builderReducer(s, {
      type: 'moveQuestion',
      key: keyOf(s, 0, 0),
      toSectionKey: s.sections[1]!.key,
      toIndex: 0,
    });
    expect(next.sections[0]!.questions.map((q) => q.id)).toEqual(['b']);
    expect(next.sections[1]!.questions.map((q) => [q.id, q.title, q.options.length])).toEqual([
      ['a', 'a', 5],
      ['c', 'c', 5],
    ]);
  });

  it('moveSection reorders sections', () => {
    const s = fromVersion(version);
    expect(
      builderReducer(s, { type: 'moveSection', from: 1, to: 0 }).sections.map((x) => x.title),
    ).toEqual(['S2', 'S1']);
  });

  it('splitEvenly gives 33.3333/33.3333/33.3334 for three questions and skips TEXT', () => {
    let s = fromVersion(version);
    s = builderReducer(s, {
      type: 'addQuestions',
      sectionKey: s.sections[0]!.key,
      questions: [bank('x'), bank('t', 'TEXT')],
    });
    s = builderReducer(s, { type: 'splitEvenly', sectionKey: s.sections[0]!.key });
    expect(s.sections[0]!.questions.map((q) => q.weight)).toEqual([
      '33.3333',
      '33.3333',
      '33.3334',
      '0',
    ]);
    expect(weightSums(toSnapshot(s)).sections[0]!.questionSum).toBe('100.0000');
  });

  it('splitEvenly over six questions sums to exactly 100', () => {
    let s = fromVersion(version);
    s = builderReducer(s, {
      type: 'addQuestions',
      sectionKey: s.sections[0]!.key,
      questions: ['p', 'q', 'r', 's'].map((id) => bank(id)),
    });
    s = builderReducer(s, { type: 'splitEvenly', sectionKey: s.sections[0]!.key });
    expect(weightSums(toSnapshot(s)).sections[0]!.questionSum).toBe('100.0000');
  });

  it('updateQuestion normalizes conflicting flags (ZERO + required → EXCLUDE)', () => {
    let s = fromVersion(version);
    const k = keyOf(s, 0, 0);
    s = builderReducer(s, { type: 'updateQuestion', key: k, patch: { isRequired: false } });
    s = builderReducer(s, { type: 'updateQuestion', key: k, patch: { unansweredPolicy: 'ZERO' } });
    expect(s.sections[0]!.questions[0]!.unansweredPolicy).toBe('ZERO');
    s = builderReducer(s, { type: 'updateQuestion', key: k, patch: { isRequired: true } });
    expect(s.sections[0]!.questions[0]!.unansweredPolicy).toBe('EXCLUDE');
  });

  it('removeSection and removeQuestion drop them', () => {
    let s = fromVersion(version);
    s = builderReducer(s, { type: 'removeQuestion', key: keyOf(s, 0, 1) });
    s = builderReducer(s, { type: 'removeSection', key: s.sections[1]!.key });
    expect(s.sections.map((x) => x.questions.map((q) => q.id))).toEqual([['a']]);
  });

  it('addSection appends an empty section with weight 0', () => {
    const s = builderReducer(fromVersion(version), { type: 'addSection' });
    expect(s.sections[2]).toMatchObject({ title: 'Section 3', weight: '0', questions: [] });
  });

  it('toContentBody sends id for existing questions and only sourceQuestionId for new ones', () => {
    let s = fromVersion(version);
    s = builderReducer(s, {
      type: 'addQuestions',
      sectionKey: s.sections[1]!.key,
      questions: [bank('new')],
    });
    s = builderReducer(s, { type: 'markRefresh', key: keyOf(s, 0, 0) });
    const body = toContentBody(s, 4);
    expect(body).toMatchObject({ version: 4, name: 'แบบประเมิน' });
    expect(body.sections[0]!.questions[0]).toEqual({
      id: 'a',
      refresh: true,
      weight: '50',
      guidance: null,
      ...flags,
    });
    expect(body.sections[1]!.questions[1]).toEqual({
      sourceQuestionId: 'new',
      weight: '0',
      guidance: null,
      ...flags,
    });
  });

  it.each(['', '.', '12.', '1e2', '-', 'abc'])(
    'a half-typed weight %j never crashes the live checks and never passes them (final review C1)',
    (w) => {
      let s = fromVersion(version);
      s = builderReducer(s, { type: 'updateQuestion', key: keyOf(s, 0, 0), patch: { weight: w } });
      s = builderReducer(s, {
        type: 'updateSection',
        key: s.sections[1]!.key,
        patch: { weight: w },
      });
      const snap = toSnapshot(s);
      expect(() => weightSums(snap)).not.toThrow();
      expect(() => publishIssues(snap)).not.toThrow();
      expect(publishIssues(snap).length).toBeGreaterThan(0);
      expect(isValidWeight(w)).toBe(false);
    },
  );

  it('accepts surrounding spaces like the server does', () => {
    expect(isValidWeight(' 100 ')).toBe(true);
    expect(isValidWeight('33.3333')).toBe(true);
    expect(isValidWeight('100.0001')).toBe(false);
  });
});
