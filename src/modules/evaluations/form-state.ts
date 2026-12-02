import type { AnswerDraft } from '@/modules/questions/preview';
import type { VersionSnapshot } from '@/modules/templates/mapping';

/** Client-safe: the PUT /draft body for the form's current state. */
export interface DraftAnswerBody {
  templateQuestionId: string;
  optionId?: string | null;
  numericValue?: string | null;
  booleanValue?: boolean | null;
  textValue?: string | null;
  isNa: boolean;
  naReason?: string | null;
  comment?: string | null;
}
export interface DraftSummary {
  strengths: string;
  improvements: string;
  developmentPlan: string;
  additionalComments: string;
}

/**
 * Every question the form has touched is sent — a cleared one goes out all-empty so the server
 * deletes it. N/A answers carry only the reason.
 */
export function toDraftBody(
  answers: Record<string, AnswerDraft>,
  summary: DraftSummary,
  version: number,
) {
  return {
    version,
    summary,
    answers: Object.entries(answers).map(([templateQuestionId, a]): DraftAnswerBody =>
      a.isNa
        ? { templateQuestionId, isNa: true, naReason: a.naReason?.trim() ? a.naReason : null }
        : {
            templateQuestionId,
            optionId: a.optionId ?? null,
            numericValue: a.numericValue?.trim() ? a.numericValue.trim() : null,
            booleanValue: a.booleanValue ?? null,
            textValue: a.textValue?.trim() ? a.textValue : null,
            isNa: false,
            naReason: null,
            comment: a.comment?.trim() ? a.comment : null,
          },
    ),
  };
}

export function sectionOf(template: VersionSnapshot, questionId: string): string | null {
  return template.sections.find((s) => s.questions.some((q) => q.id === questionId))?.id ?? null;
}
