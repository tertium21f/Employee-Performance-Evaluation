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
          create: s.questions.map(({ id: _id, sectionId: _s, options, config, ...q }) => ({
            ...q,
            config: config as Prisma.InputJsonValue,
            options: {
              create: options.map(({ id: _o, templateQuestionId: _t, ...o }) => o),
            },
          })),
        },
      },
    });
  }
}
