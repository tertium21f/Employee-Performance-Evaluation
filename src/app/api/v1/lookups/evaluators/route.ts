import { prisma } from '@/lib/db';
import { withAuth } from '@/lib/route';
import { listApproverOptions, listEvaluatorOptions } from '@/modules/assignments/service';

/** Evaluator candidates (evaluation.edit) plus approver candidates (evaluation.approve). */
export const GET = withAuth({ permission: 'assignment.view' }, async () =>
  Response.json({
    data: await listEvaluatorOptions(prisma),
    approvers: await listApproverOptions(prisma),
  }),
);
