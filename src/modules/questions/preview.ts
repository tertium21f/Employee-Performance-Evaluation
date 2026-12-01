import {
  calculateScore,
  type QuestionStatus,
  type ScoringIssueCode,
  type ScoringQuestion,
  validateQuestionDefinition,
} from '@/modules/scoring';

export interface AnswerDraft {
  optionId?: string;
  numericValue?: string;
  booleanValue?: boolean;
  textValue?: string;
  isNa?: boolean;
  naReason?: string;
  comment?: string;
}

export interface PreviewResult {
  status: QuestionStatus;
  actual: string | null;
  max: string | null;
  normalized: string | null;
  issues: ScoringIssueCode[];
}

const DECIMAL = /^\d+(\.\d+)?$/;

/** True when the definition is complete enough to score (the editor previews half-typed values). */
function scorable(q: ScoringQuestion): boolean {
  const values = [
    ...(q.options ?? []).map((o) => o.score),
    ...(q.numeric ? [q.numeric.min, q.numeric.max] : []),
    ...(q.yesNo ? [q.yesNo.yesScore, q.yesNo.noScore] : []),
  ];
  return values.every((v) => DECIMAL.test(v)) && validateQuestionDefinition(q).length === 0;
}

/**
 * Scores one answer with the real Scoring Engine (single-question template), for previews.
 * Returns null while the definition itself is incomplete or invalid.
 */
export function previewAnswer(q: ScoringQuestion, answer: AnswerDraft): PreviewResult | null {
  if (!scorable(q)) return null;
  const { result, issues } = calculateScore(
    {
      sections: [
        {
          id: 'preview',
          weight: '100',
          questions: [{ ...q, weight: q.type === 'TEXT' ? '0' : '100' }],
        },
      ],
    },
    [{ questionId: q.id, ...answer }],
    { precision: 2 },
  );
  const r = result.sections[0]!.questions[0]!;
  return {
    status: r.status,
    actual: r.actual,
    max: r.max,
    normalized: r.normalized,
    issues: issues.filter((i) => i.questionId === q.id).map((i) => i.code),
  };
}

const ISSUE_TEXT: Partial<Record<ScoringIssueCode, string>> = {
  REQUIRED_UNANSWERED: 'คำถามนี้ต้องตอบ',
  SECTION_ALL_NA: 'ทุกข้อใน Section นี้เป็น N/A — ต้องมีอย่างน้อย 1 ข้อที่ประเมินได้',
  INVALID_ANSWER: 'คำตอบไม่ถูกต้อง (นอกช่วงที่กำหนดหรือไม่ใช่ตัวเลข)',
  NA_NOT_ALLOWED: 'คำถามนี้ไม่อนุญาตให้เลือก N/A',
  NA_REASON_REQUIRED: 'กรุณาระบุเหตุผลที่เลือก N/A',
  COMMENT_REQUIRED: 'กรุณาระบุความคิดเห็น',
};

export function issueText(code: ScoringIssueCode): string {
  return ISSUE_TEXT[code] ?? code;
}
