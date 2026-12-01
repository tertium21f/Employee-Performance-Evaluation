import {
  calculateScore,
  type QuestionStatus,
  type ScoringIssueCode,
  type ScoringQuestion,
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

/** Scores one answer with the real Scoring Engine (single-question template), for previews. */
export function previewAnswer(q: ScoringQuestion, answer: AnswerDraft): PreviewResult {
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
  INVALID_ANSWER: 'คำตอบไม่ถูกต้อง (นอกช่วงที่กำหนดหรือไม่ใช่ตัวเลข)',
  NA_NOT_ALLOWED: 'คำถามนี้ไม่อนุญาตให้เลือก N/A',
  NA_REASON_REQUIRED: 'กรุณาระบุเหตุผลที่เลือก N/A',
  COMMENT_REQUIRED: 'กรุณาระบุความคิดเห็น',
};

export function issueText(code: ScoringIssueCode): string {
  return ISSUE_TEXT[code] ?? code;
}
