import { calculateScore, D, toFixedHalfUp, validateTemplate } from '@/modules/scoring';
import { issueText, type AnswerDraft } from '@/modules/questions/preview';
import { toScoringTemplate, type VersionSnapshot } from './mapping';

export interface TemplatePreviewResult {
  final: string | null;
  sections: { id: string; score: string | null; status: 'SCORED' | 'NOT_SCORED' | 'ALL_NA' }[];
  issues: { questionId?: string; sectionId?: string; message: string }[];
}

/**
 * Scores a whole template with the real Scoring Engine for the preview page (nothing is saved).
 * Returns null while the template itself would not pass Publish validation.
 */
export function previewTemplate(
  v: VersionSnapshot,
  answers: Record<string, AnswerDraft>,
): TemplatePreviewResult | null {
  const template = toScoringTemplate(v);
  if (validateTemplate(template).length > 0) return null;
  const { result, issues } = calculateScore(
    template,
    Object.entries(answers).map(([questionId, a]) => ({ questionId, ...a })),
    { precision: 2 },
  );
  const allNa = new Set(issues.filter((i) => i.code === 'SECTION_ALL_NA').map((i) => i.sectionId));
  return {
    final: result.final,
    sections: result.sections.map((s) => {
      const status = !s.scored ? 'NOT_SCORED' : allNa.has(s.sectionId) ? 'ALL_NA' : 'SCORED';
      return {
        id: s.sectionId,
        status,
        score: status === 'SCORED' && s.rawScore !== null ? toFixedHalfUp(D(s.rawScore), 2) : null,
      };
    }),
    issues: issues.map((i) => ({
      ...(i.questionId ? { questionId: i.questionId } : {}),
      ...(i.sectionId && !i.questionId ? { sectionId: i.sectionId } : {}),
      message: issueText(i.code),
    })),
  };
}
