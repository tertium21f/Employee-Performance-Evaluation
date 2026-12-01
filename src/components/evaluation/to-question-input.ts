import type { VersionQuestion } from '@/modules/templates/versions';
import type { QuestionInputQuestion } from './question-input';

/** A template snapshot question in the shape QuestionInput renders (never carries scores). */
export function toQuestionInput(q: VersionQuestion): QuestionInputQuestion {
  return {
    id: q.id,
    code: q.code,
    title: q.title,
    description: q.description,
    type: q.type,
    isRequired: q.isRequired,
    allowNa: q.allowNa,
    requireNaReason: q.requireNaReason,
    requireComment: q.requireComment,
    options: q.options.map((o) => ({
      id: o.id,
      valueLabel: o.valueLabel,
      description: o.description,
    })),
    numeric:
      q.type === 'NUMERIC' ? { min: q.config.min ?? '0', max: q.config.max ?? '0' } : undefined,
  };
}
