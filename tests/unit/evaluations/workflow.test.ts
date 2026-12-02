import { describe, expect, it } from 'vitest';
import {
  EVALUATION_STATUSES,
  TRANSITIONS,
  WorkflowError,
  nextStatus,
  type EvaluationStatus,
  type WorkflowAction,
} from '@/modules/evaluations/workflow';

/** Design §7 — the only legal moves. */
const ALLOWED: [WorkflowAction, EvaluationStatus, EvaluationStatus][] = [
  ['START', 'PENDING', 'IN_PROGRESS'],
  ['SUBMIT', 'IN_PROGRESS', 'SUBMITTED'],
  ['BEGIN_REVIEW', 'SUBMITTED', 'UNDER_REVIEW'],
  ['APPROVE', 'UNDER_REVIEW', 'APPROVED'],
  ['RETURN', 'UNDER_REVIEW', 'RETURNED'],
  ['RESUME', 'RETURNED', 'IN_PROGRESS'],
  ['REOPEN', 'APPROVED', 'RETURNED'],
  ['CANCEL', 'PENDING', 'CANCELLED'],
  ['CANCEL', 'IN_PROGRESS', 'CANCELLED'],
  ['CANCEL', 'RETURNED', 'CANCELLED'],
];
const ACTIONS = Object.keys(TRANSITIONS) as WorkflowAction[];

describe('nextStatus', () => {
  it.each(ALLOWED)('%s: %s → %s', (action, from, to) => {
    expect(nextStatus(action, from, 'เหตุผล')).toBe(to);
  });

  const forbidden = ACTIONS.flatMap((action) =>
    EVALUATION_STATUSES.filter((from) => !ALLOWED.some(([a, f]) => a === action && f === from)).map(
      (from) => [action, from] as const,
    ),
  );

  it.each(forbidden)('%s from %s is rejected', (action, from) => {
    try {
      nextStatus(action, from, 'เหตุผล');
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(WorkflowError);
      expect((e as WorkflowError).code).toBe('INVALID_TRANSITION');
    }
  });

  it.each([
    ['RETURN', 'UNDER_REVIEW'],
    ['REOPEN', 'APPROVED'],
    ['CANCEL', 'PENDING'],
  ] as const)('%s requires a non-blank reason', (action, from) => {
    for (const reason of [undefined, '', '   ']) {
      expect(() => nextStatus(action, from, reason)).toThrowError(
        expect.objectContaining({ code: 'REASON_REQUIRED' }),
      );
    }
  });

  it('does not require a reason to approve or submit', () => {
    expect(nextStatus('APPROVE', 'UNDER_REVIEW')).toBe('APPROVED');
    expect(nextStatus('SUBMIT', 'IN_PROGRESS')).toBe('SUBMITTED');
  });

  it('never jumps straight from submitted to approved or from approved to in progress', () => {
    expect(() => nextStatus('APPROVE', 'SUBMITTED')).toThrow(WorkflowError);
    expect(() => nextStatus('RESUME', 'APPROVED')).toThrow(WorkflowError);
  });

  it('maps each action to its permission', () => {
    expect(TRANSITIONS.SUBMIT.permission).toBe('evaluation.submit');
    expect(TRANSITIONS.APPROVE.permission).toBe('evaluation.approve');
    expect(TRANSITIONS.REOPEN.permission).toBe('evaluation.reopen');
    expect(TRANSITIONS.CANCEL.permission).toBe('assignment.manage');
  });
});
