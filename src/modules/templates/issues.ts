import { validateTemplate, type TemplateIssue, type TemplateIssueCode } from '@/modules/scoring';
import type { QuestionLike } from '@/modules/questions/mapping';
import { toScoringTemplate } from './mapping';

interface Names {
  sections: Map<string, string>;
  questions: Map<string, string>;
}

const num = (v?: string) => (v === undefined ? '' : String(Number(v)));

const TEXT: Record<TemplateIssueCode, (i: TemplateIssue, s: string, q: string) => string> = {
  NO_SECTIONS: () => 'ยังไม่มี Section ในแบบประเมิน',
  NO_SCORED_SECTION: () => 'ต้องมีอย่างน้อย 1 Section ที่มีคำถามคิดคะแนน',
  EMPTY_SECTION: (_, s) => `Section "${s}" ยังไม่มีคำถาม`,
  SECTION_WEIGHT_SUM: (i) => `น้ำหนักรวมของทุก Section ต้องเท่ากับ 100 (ตอนนี้ ${num(i.actual)})`,
  QUESTION_WEIGHT_SUM: (i, s) => `น้ำหนักคำถามใน Section "${s}" ต้องรวมได้ 100 (ตอนนี้ ${num(i.actual)})`,
  WEIGHT_OUT_OF_RANGE: (i, s, q) =>
    i.questionId
      ? `น้ำหนักของคำถาม "${q}" ต้องมากกว่า 0 และไม่เกิน 100`
      : `น้ำหนักของ Section "${s}" ต้องมากกว่า 0 และไม่เกิน 100`,
  TEXT_SECTION_HAS_WEIGHT: (_, s) => `Section "${s}" มีแต่คำถามแบบข้อความ จึงต้องมีน้ำหนัก 0`,
  TEXT_QUESTION_HAS_WEIGHT: (_, __, q) => `คำถามแบบข้อความ "${q}" ต้องมีน้ำหนัก 0`,
  MAX_SCORE_NOT_POSITIVE: (_, __, q) => `คำถาม "${q}" ต้องมีคะแนนสูงสุดมากกว่า 0`,
  OPTIONS_REQUIRED: (_, __, q) => `คำถาม "${q}" ต้องมีตัวเลือกอย่างน้อย 2 รายการ`,
  DUPLICATE_OPTION_ID: (_, __, q) => `คำถาม "${q}" มีตัวเลือกซ้ำกัน`,
  NUMERIC_RANGE_INVALID: (_, __, q) => `ช่วงคะแนนของคำถาม "${q}" ไม่ถูกต้อง`,
  NEGATIVE_SCORE: (_, __, q) => `คำถาม "${q}" มีคะแนนติดลบ`,
};

export function templateIssueText(issue: TemplateIssue, names: Names): string {
  const s = (issue.sectionId && names.sections.get(issue.sectionId)) || 'ไม่มีชื่อ';
  const q = (issue.questionId && names.questions.get(issue.questionId)) || 'ไม่มีชื่อ';
  return TEXT[issue.code](issue, s, q);
}

export interface PublishIssue {
  code: TemplateIssueCode;
  sectionId?: string;
  questionId?: string;
  message: string;
}

/** Anything shaped like a version: VersionDetail on the server, the Builder's live snapshot on the client. */
export interface IssueSource {
  sections: {
    id: string;
    title: string;
    weight: string;
    questions: (QuestionLike & { weight: string; code: string; title: string })[];
  }[];
}

/** Weight Validation (Design §8.3) with Thai messages naming the section/question. Pure. */
export function publishIssues(v: IssueSource): PublishIssue[] {
  const names = {
    sections: new Map(v.sections.map((s) => [s.id, s.title])),
    questions: new Map(
      v.sections.flatMap((s) => s.questions).map((q) => [q.id, `${q.code} ${q.title}`]),
    ),
  };
  return validateTemplate(toScoringTemplate(v)).map((issue) => ({
    code: issue.code,
    ...(issue.sectionId ? { sectionId: issue.sectionId } : {}),
    ...(issue.questionId ? { questionId: issue.questionId } : {}),
    message: templateIssueText(issue, names),
  }));
}
