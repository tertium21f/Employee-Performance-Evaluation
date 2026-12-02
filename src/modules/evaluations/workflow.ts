export const EVALUATION_STATUSES = [
  'PENDING',
  'IN_PROGRESS',
  'SUBMITTED',
  'UNDER_REVIEW',
  'RETURNED',
  'APPROVED',
  'CANCELLED',
] as const;
export type EvaluationStatus = (typeof EVALUATION_STATUSES)[number];

export type WorkflowAction =
  'START' | 'SUBMIT' | 'BEGIN_REVIEW' | 'APPROVE' | 'RETURN' | 'RESUME' | 'REOPEN' | 'CANCEL';

export interface TransitionRule {
  from: readonly EvaluationStatus[];
  to: EvaluationStatus;
  permission: string;
  requiresReason: boolean;
}

/** Single source of truth for the evaluation state machine (Design §7). */
export const TRANSITIONS: Record<WorkflowAction, TransitionRule> = {
  START: {
    from: ['PENDING'],
    to: 'IN_PROGRESS',
    permission: 'evaluation.edit',
    requiresReason: false,
  },
  SUBMIT: {
    from: ['IN_PROGRESS'],
    to: 'SUBMITTED',
    permission: 'evaluation.submit',
    requiresReason: false,
  },
  BEGIN_REVIEW: {
    from: ['SUBMITTED'],
    to: 'UNDER_REVIEW',
    permission: 'evaluation.approve',
    requiresReason: false,
  },
  APPROVE: {
    from: ['UNDER_REVIEW'],
    to: 'APPROVED',
    permission: 'evaluation.approve',
    requiresReason: false,
  },
  RETURN: {
    from: ['UNDER_REVIEW'],
    to: 'RETURNED',
    permission: 'evaluation.approve',
    requiresReason: true,
  },
  RESUME: {
    from: ['RETURNED'],
    to: 'IN_PROGRESS',
    permission: 'evaluation.edit',
    requiresReason: false,
  },
  REOPEN: {
    from: ['APPROVED'],
    to: 'RETURNED',
    permission: 'evaluation.reopen',
    requiresReason: true,
  },
  CANCEL: {
    from: ['PENDING', 'IN_PROGRESS', 'RETURNED'],
    to: 'CANCELLED',
    permission: 'assignment.manage',
    requiresReason: true,
  },
};

export class WorkflowError extends Error {
  constructor(
    readonly code: 'INVALID_TRANSITION' | 'REASON_REQUIRED',
    message: string,
  ) {
    super(message);
    this.name = 'WorkflowError';
  }
}

export function nextStatus(
  action: WorkflowAction,
  current: EvaluationStatus,
  reason?: string,
): EvaluationStatus {
  const rule = TRANSITIONS[action];
  if (!rule.from.includes(current)) {
    throw new WorkflowError('INVALID_TRANSITION', `ไม่สามารถ ${action} จากสถานะ ${current}`);
  }
  if (rule.requiresReason && (reason ?? '').trim() === '') {
    throw new WorkflowError('REASON_REQUIRED', 'กรุณาระบุเหตุผล');
  }
  return rule.to;
}
