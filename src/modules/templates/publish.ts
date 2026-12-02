import { z } from 'zod';
import { AppError, parseInput } from '@/lib/errors';
import type { DbClient } from '@/lib/prisma-client';
import { writeAudit } from '@/modules/audit/service';
import type { AuthContext } from '@/modules/rbac/policy';
import { publishIssues } from './issues';
import { getVersion } from './versions';

export { publishIssues, type PublishIssue } from './issues';

const versionInput = z.object({ version: z.number().int().min(1) });

export async function publishVersion(db: DbClient, actor: AuthContext, id: string, raw: unknown) {
  const input = parseInput(versionInput, raw);
  await db.$transaction(async (tx) => {
    const v = await getVersion(tx, id);
    if (v.status !== 'DRAFT') throw new AppError('CONFLICT', 'เวอร์ชันนี้เผยแพร่ไปแล้ว');
    if (v.version !== input.version) throw new AppError('VERSION_CONFLICT');
    const issues = publishIssues(v);
    if (issues.length > 0) {
      throw new AppError('VALIDATION', 'แบบประเมินยังไม่พร้อมเผยแพร่', { issues });
    }
    const updated = await tx.templateVersion.updateMany({
      where: { id, version: input.version, status: 'DRAFT' },
      data: {
        status: 'PUBLISHED',
        publishedAt: new Date(),
        publishedById: actor.userId,
        version: { increment: 1 },
        updatedById: actor.userId,
      },
    });
    if (updated.count === 0) throw new AppError('VERSION_CONFLICT');
    await tx.evaluationTemplate.update({
      where: { id: v.templateId },
      data: { name: v.name, description: v.description, updatedById: actor.userId },
    });
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'TEMPLATE_PUBLISH',
      module: 'template',
      recordId: id,
      newValue: await getVersion(tx, id),
    });
  });
}

export async function archiveVersion(db: DbClient, actor: AuthContext, id: string, raw: unknown) {
  const input = parseInput(versionInput, raw);
  await db.$transaction(async (tx) => {
    const v = await getVersion(tx, id);
    if (v.status !== 'PUBLISHED') {
      throw new AppError('CONFLICT', 'Archive ได้เฉพาะเวอร์ชันที่เผยแพร่แล้ว');
    }
    const updated = await tx.templateVersion.updateMany({
      where: { id, version: input.version, status: 'PUBLISHED' },
      data: { status: 'ARCHIVED', version: { increment: 1 }, updatedById: actor.userId },
    });
    if (updated.count === 0) throw new AppError('VERSION_CONFLICT');
    await writeAudit(tx, {
      userId: actor.userId,
      action: 'TEMPLATE_ARCHIVE',
      module: 'template',
      recordId: id,
      previousValue: { status: 'PUBLISHED', versionNo: v.versionNo },
      newValue: { status: 'ARCHIVED', versionNo: v.versionNo },
    });
  });
}
