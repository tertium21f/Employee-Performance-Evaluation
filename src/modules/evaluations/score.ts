import { calculateScore, type QuestionResult, type ScoringIssueCode } from '@/modules/scoring';
import { gradeFor, type GradeItem } from '@/modules/grading';
import { issueText, type AnswerDraft } from '@/modules/questions/preview';
import { toScoringTemplate, type VersionSnapshot } from '@/modules/templates/mapping';

/** Pure: used by submit on the server and by the live preview in the form. */
export interface EvaluationScoreResult {
  ok: boolean;
  issues: { code: ScoringIssueCode; questionId?: string; sectionId?: string; message: string }[];
  final: string | null;
  finalRaw: string | null;
  grade: { code: string; label: string } | null;
  sections: {
    sectionId: string;
    rawScore: string | null;
    weight: string;
    effectiveWeight: string;
    weightedScore: string;
  }[];
  questions: QuestionResult[];
}

export function scoreEvaluation(
  template: VersionSnapshot,
  answers: Record<string, AnswerDraft>,
  opts: { precision: number; gradeItems: GradeItem[] | null },
): EvaluationScoreResult {
  const { result, issues } = calculateScore(
    toScoringTemplate(template),
    Object.entries(answers).map(([questionId, a]) => ({ questionId, ...a })),
    { precision: opts.precision },
  );
  const grade =
    result.final !== null && opts.gradeItems ? gradeFor(result.final, opts.gradeItems) : null;
  return {
    ok: issues.length === 0,
    issues: issues.map((i) => ({
      code: i.code,
      ...(i.questionId ? { questionId: i.questionId } : {}),
      ...(i.sectionId ? { sectionId: i.sectionId } : {}),
      message: issueText(i.code),
    })),
    final: result.final,
    finalRaw: result.finalRaw,
    grade: grade ? { code: grade.code, label: grade.label } : null,
    sections: result.sections.map((s) => ({
      sectionId: s.sectionId,
      rawScore: s.scored ? s.rawScore : null,
      weight: s.weight,
      effectiveWeight: s.effectiveWeight,
      weightedScore: s.weightedScore,
    })),
    questions: result.sections.flatMap((s) => s.questions),
  };
}

const answered = (a: AnswerDraft | undefined) =>
  !!a &&
  (!!a.isNa ||
    !!a.optionId ||
    !!a.numericValue?.trim() ||
    (a.booleanValue ?? null) !== null ||
    !!a.textValue?.trim());

export function answeredCount(template: VersionSnapshot, answers: Record<string, AnswerDraft>) {
  const questions = template.sections.flatMap((s) => s.questions);
  return {
    answered: questions.filter((q) => answered(answers[q.id])).length,
    total: questions.length,
    requiredLeft: questions.filter((q) => q.isRequired && !answered(answers[q.id])).length,
  };
}
