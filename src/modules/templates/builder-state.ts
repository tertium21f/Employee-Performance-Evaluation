import { D, toFixedHalfUp } from '@/modules/scoring';
import type { QuestionDetail } from '@/modules/questions/service';
import { normalizeFlags } from '@/modules/questions/flags';
import type { IssueSource } from './issues';
import type { DraftContent } from './schemas';
import type { VersionDetail, VersionQuestion } from './versions';

/** Pure state for the Template Builder (no React) — the page keeps it in a reducer. */
export interface BuilderQuestion extends Omit<VersionQuestion, 'id'> {
  key: string;
  /** template question id when it already exists in this draft */
  id?: string;
  refresh?: boolean;
}
export interface BuilderSection {
  key: string;
  title: string;
  description: string;
  weight: string;
  questions: BuilderQuestion[];
}
export interface BuilderState {
  name: string;
  description: string;
  evaluatorInstructions: string;
  sections: BuilderSection[];
}
export type BankQuestionForBuilder = Pick<
  QuestionDetail,
  | 'id'
  | 'code'
  | 'title'
  | 'description'
  | 'category'
  | 'type'
  | 'config'
  | 'options'
  | 'revision'
  | 'isRequired'
  | 'unansweredPolicy'
  | 'allowNa'
  | 'requireNaReason'
  | 'requireComment'
>;
type QuestionPatch = Partial<
  Pick<
    BuilderQuestion,
    | 'weight'
    | 'guidance'
    | 'isRequired'
    | 'unansweredPolicy'
    | 'allowNa'
    | 'requireNaReason'
    | 'requireComment'
  >
>;
export type BuilderAction =
  | {
      type: 'setMeta';
      patch: Partial<Pick<BuilderState, 'name' | 'description' | 'evaluatorInstructions'>>;
    }
  | { type: 'addSection' }
  | { type: 'removeSection'; key: string }
  | { type: 'moveSection'; from: number; to: number }
  | {
      type: 'updateSection';
      key: string;
      patch: Partial<Pick<BuilderSection, 'title' | 'description' | 'weight'>>;
    }
  | { type: 'addQuestions'; sectionKey: string; questions: BankQuestionForBuilder[] }
  | { type: 'removeQuestion'; key: string }
  | { type: 'moveQuestion'; key: string; toSectionKey: string; toIndex: number }
  | { type: 'updateQuestion'; key: string; patch: QuestionPatch }
  | { type: 'markRefresh'; key: string }
  | { type: 'splitEvenly'; sectionKey: string };

const newKey = () => crypto.randomUUID();

export function fromVersion(v: VersionDetail): BuilderState {
  return {
    name: v.name,
    description: v.description ?? '',
    evaluatorInstructions: v.evaluatorInstructions ?? '',
    sections: v.sections.map((s) => ({
      key: s.id,
      title: s.title,
      description: s.description ?? '',
      weight: s.weight,
      questions: s.questions.map((q) => ({ ...q, key: q.id })),
    })),
  };
}

function fromBank(q: BankQuestionForBuilder): BuilderQuestion {
  return {
    key: newKey(),
    sortOrder: 0,
    sourceQuestionId: q.id,
    sourceQuestionRevision: q.revision,
    currentRevision: q.revision,
    sourceActive: true,
    code: q.code,
    title: q.title,
    description: q.description,
    guidance: null,
    categoryName: q.category.name,
    type: q.type,
    config: (q.config ?? {}) as Record<string, string>,
    options: q.options,
    weight: '0',
    isRequired: q.isRequired,
    unansweredPolicy: q.unansweredPolicy,
    allowNa: q.allowNa,
    requireNaReason: q.requireNaReason,
    requireComment: q.requireComment,
  };
}

const move = <T>(list: T[], from: number, to: number) => {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, item!);
  return next;
};
const mapQuestion = (
  s: BuilderState,
  key: string,
  fn: (q: BuilderQuestion) => BuilderQuestion,
): BuilderState => ({
  ...s,
  sections: s.sections.map((sec) => ({
    ...sec,
    questions: sec.questions.map((q) => (q.key === key ? fn(q) : q)),
  })),
});

/** Equal weights to 4 decimals; the last scored question takes the remainder so the sum is 100. */
function evenWeights(n: number): string[] {
  if (n === 0) return [];
  const each = D('100').div(n).toDecimalPlaces(4, 1); // ROUND_DOWN
  const last = D('100').minus(each.times(n - 1));
  return [
    ...Array.from({ length: n - 1 }, () => toFixedHalfUp(each, 4)),
    toFixedHalfUp(last, 4),
  ].map((w) => String(Number(w)));
}

export function builderReducer(s: BuilderState, a: BuilderAction): BuilderState {
  switch (a.type) {
    case 'setMeta':
      return { ...s, ...a.patch };
    case 'addSection':
      return {
        ...s,
        sections: [
          ...s.sections,
          {
            key: newKey(),
            title: `Section ${s.sections.length + 1}`,
            description: '',
            weight: '0',
            questions: [],
          },
        ],
      };
    case 'removeSection':
      return { ...s, sections: s.sections.filter((x) => x.key !== a.key) };
    case 'moveSection':
      return { ...s, sections: move(s.sections, a.from, a.to) };
    case 'updateSection':
      return {
        ...s,
        sections: s.sections.map((x) => (x.key === a.key ? { ...x, ...a.patch } : x)),
      };
    case 'addQuestions': {
      const present = new Set(
        s.sections.flatMap((x) => x.questions.map((q) => q.sourceQuestionId)),
      );
      const fresh = a.questions.filter((q) => !present.has(q.id)).map(fromBank);
      return {
        ...s,
        sections: s.sections.map((x) =>
          x.key === a.sectionKey ? { ...x, questions: [...x.questions, ...fresh] } : x,
        ),
      };
    }
    case 'removeQuestion':
      return {
        ...s,
        sections: s.sections.map((x) => ({
          ...x,
          questions: x.questions.filter((q) => q.key !== a.key),
        })),
      };
    case 'moveQuestion': {
      const q = s.sections.flatMap((x) => x.questions).find((x) => x.key === a.key);
      if (!q) return s;
      const without = s.sections.map((x) => ({
        ...x,
        questions: x.questions.filter((y) => y.key !== a.key),
      }));
      return {
        ...s,
        sections: without.map((x) => {
          if (x.key !== a.toSectionKey) return x;
          const questions = [...x.questions];
          questions.splice(Math.max(0, Math.min(a.toIndex, questions.length)), 0, q);
          return { ...x, questions };
        }),
      };
    }
    case 'updateQuestion':
      return mapQuestion(s, a.key, (q) => normalizeFlags({ ...q, ...a.patch }, q.type));
    case 'markRefresh':
      return mapQuestion(s, a.key, (q) => ({ ...q, refresh: true }));
    case 'splitEvenly':
      return {
        ...s,
        sections: s.sections.map((x) => {
          if (x.key !== a.sectionKey) return x;
          const weights = evenWeights(x.questions.filter((q) => q.type !== 'TEXT').length);
          let i = 0;
          return {
            ...x,
            questions: x.questions.map((q) =>
              q.type === 'TEXT' ? { ...q, weight: '0' } : { ...q, weight: weights[i++]! },
            ),
          };
        }),
      };
  }
}

const flagsOf = (q: BuilderQuestion) => ({
  isRequired: q.isRequired,
  unansweredPolicy: q.unansweredPolicy,
  allowNa: q.allowNa,
  requireNaReason: q.requireNaReason,
  requireComment: q.requireComment,
});

export function toContentBody(s: BuilderState, version: number): DraftContent {
  return {
    version,
    name: s.name,
    description: s.description || null,
    evaluatorInstructions: s.evaluatorInstructions || null,
    sections: s.sections.map((x) => ({
      title: x.title,
      description: x.description || null,
      weight: x.weight,
      questions: x.questions.map((q) =>
        q.id
          ? {
              id: q.id,
              ...(q.refresh ? { refresh: true } : {}),
              weight: q.weight,
              guidance: q.guidance,
              ...flagsOf(q),
            }
          : {
              sourceQuestionId: q.sourceQuestionId!,
              weight: q.weight,
              guidance: q.guidance,
              ...flagsOf(q),
            },
      ),
    })),
  };
}

/** Same rule as the server's weightString: 0–100, at most 4 decimals (surrounding spaces allowed). */
export function isValidWeight(w: string): boolean {
  const t = w.trim();
  return /^\d+(\.\d{1,4})?$/.test(t) && Number(t) <= 100;
}

/** A weight the user is still typing ('', '.', '12.') counts as 0 so the live checks never throw. */
const safeWeight = (w: string) => (isValidWeight(w) ? w.trim() : '0');

/** Live view for weightSums / publishIssues / previews — keys stand in for ids. */
export function toSnapshot(s: BuilderState): IssueSource {
  return {
    sections: s.sections.map((x) => ({
      id: x.key,
      title: x.title,
      weight: safeWeight(x.weight),
      questions: x.questions.map((q) => ({ ...q, id: q.key, weight: safeWeight(q.weight) })),
    })),
  };
}
