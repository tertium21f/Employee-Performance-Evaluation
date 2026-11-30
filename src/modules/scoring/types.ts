export type QuestionType = 'RATING' | 'NUMERIC' | 'YES_NO' | 'SINGLE_CHOICE' | 'TEXT';
export type UnansweredPolicy = 'EXCLUDE' | 'ZERO';

export interface ScoringOption {
  id: string;
  score: string;
}

export interface ScoringQuestion {
  id: string;
  type: QuestionType;
  weight: string;
  isRequired: boolean;
  unansweredPolicy: UnansweredPolicy;
  allowNa: boolean;
  requireNaReason: boolean;
  requireComment: boolean;
  /** RATING, SINGLE_CHOICE */
  options?: ScoringOption[];
  /** NUMERIC */
  numeric?: { min: string; max: string };
  /** YES_NO */
  yesNo?: { yesScore: string; noScore: string };
}

export interface ScoringSection {
  id: string;
  weight: string;
  questions: ScoringQuestion[];
}

export interface ScoringTemplate {
  sections: ScoringSection[];
}

export interface Answer {
  questionId: string;
  isNa?: boolean;
  naReason?: string;
  comment?: string;
  optionId?: string;
  numericValue?: string;
  booleanValue?: boolean;
  textValue?: string;
}

export type QuestionStatus =
  'COUNTED' | 'NA' | 'UNANSWERED_EXCLUDED' | 'UNANSWERED_ZERO' | 'NOT_SCORED' | 'INVALID';

export interface QuestionResult {
  questionId: string;
  status: QuestionStatus;
  actual: string | null;
  max: string | null;
  normalized: string | null;
  weight: string;
  effectiveWeight: string;
  weightedScore: string;
}

export interface SectionResult {
  sectionId: string;
  weight: string;
  effectiveWeight: string;
  scored: boolean;
  rawScore: string | null;
  weightedScore: string;
  questions: QuestionResult[];
}

export interface ScoreResult {
  finalRaw: string | null;
  final: string | null;
  precision: number;
  sections: SectionResult[];
}

export type ScoringIssueCode =
  | 'SECTION_ALL_NA'
  | 'REQUIRED_UNANSWERED'
  | 'NA_NOT_ALLOWED'
  | 'NA_REASON_REQUIRED'
  | 'COMMENT_REQUIRED'
  | 'INVALID_ANSWER'
  | 'UNKNOWN_QUESTION';

export interface ScoringIssue {
  code: ScoringIssueCode;
  sectionId?: string;
  questionId?: string;
}

export interface ScoreOutcome {
  result: ScoreResult;
  issues: ScoringIssue[];
}
