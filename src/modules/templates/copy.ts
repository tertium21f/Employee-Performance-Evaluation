import type { Prisma } from '@/generated/prisma/client';

type Tx = Prisma.TransactionClient;

/** Copies sections → questions → options (order, snapshot, weights, flags) into another draft. */
export async function copyVersionContent(tx: Tx, fromVersionId: string, toVersionId: string) {
  const sections = await tx.templateSection.findMany({
    where: { templateVersionId: fromVersionId },
    orderBy: { sortOrder: 'asc' },
    include: {
      questions: {
        orderBy: { sortOrder: 'asc' },
        include: { options: { orderBy: { sortOrder: 'asc' } } },
      },
    },
  });
  for (const s of sections) {
    await tx.templateSection.create({
      data: {
        templateVersionId: toVersionId,
        sortOrder: s.sortOrder,
        title: s.title,
        description: s.description,
        weight: s.weight,
        questions: {
          create: s.questions.map((q) => ({
            sortOrder: q.sortOrder,
            sourceQuestionId: q.sourceQuestionId,
            sourceQuestionRevision: q.sourceQuestionRevision,
            code: q.code,
            title: q.title,
            description: q.description,
            guidance: q.guidance,
            categoryName: q.categoryName,
            type: q.type,
            config: q.config as Prisma.InputJsonValue,
            weight: q.weight,
            isRequired: q.isRequired,
            unansweredPolicy: q.unansweredPolicy,
            allowNa: q.allowNa,
            requireNaReason: q.requireNaReason,
            requireComment: q.requireComment,
            options: {
              create: q.options.map((o) => ({
                sortOrder: o.sortOrder,
                valueLabel: o.valueLabel,
                description: o.description,
                score: o.score,
              })),
            },
          })),
        },
      },
    });
  }
}
