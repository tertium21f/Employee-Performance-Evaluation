import type { Prisma } from '@/generated/prisma/client';
import { SUPER_PERMISSION, type AuthContext } from '@/modules/rbac/policy';

const seesAll = (ctx: AuthContext) =>
  ctx.permissions.has(SUPER_PERMISSION) || ctx.dataScope === 'ALL';

/** Design §6.2 data scope for evaluation documents — every evaluation query goes through this. */
export function evaluationScopeWhere(ctx: AuthContext): Prisma.EvaluationWhereInput {
  if (seesAll(ctx)) return {};
  const mine: Prisma.EvaluationWhereInput = {
    assignment: { OR: [{ evaluatorUserId: ctx.userId }, { approverUserId: ctx.userId }] },
  };
  if (ctx.dataScope === 'DEPARTMENTS') {
    return {
      OR: [mine, { assignment: { employee: { departmentId: { in: ctx.departmentIds } } } }],
    };
  }
  return mine;
}

/**
 * Evaluators see scores only when the period allows it (D-05); everyone else who can open the
 * document sees them — including the document's approver when they are also its evaluator (D-54).
 */
export function canSeeScores(
  ctx: AuthContext,
  period: { scoreVisibleToEvaluator: boolean | null },
  evaluatorUserId: string,
  approverUserId?: string | null,
): boolean {
  if (seesAll(ctx) || ctx.userId !== evaluatorUserId) return true;
  if (approverUserId && ctx.userId === approverUserId) return true;
  return period.scoreVisibleToEvaluator === true;
}

/** HR-level viewers may open documents of periods that are still drafts; evaluators may not. */
export const seesDraftPeriods = seesAll;
