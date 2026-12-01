import { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';
import { AppError, parseInput } from '@/lib/errors';
import type { DbClient } from '@/lib/prisma-client';
import { writeAudit } from '@/modules/audit/service';
import type { AuthContext } from '@/modules/rbac/policy';
import { validateGradingScale, type GradeItem, type GradingIssueCode } from './grade';

type Tx = Prisma.TransactionClient;

export interface GradingVersionView {
  id: string;
  versionNo: number;
  note: string | null;
  createdAt: string;
  createdByName: string | null;
  items: GradeItem[];
  usedByPeriods: { id: string; name: string }[];
}
export interface GradingScaleView {
  code: string;
  name: string;
  current: GradingVersionView;
  /** newest first, including current */
  history: GradingVersionView[];
}

export const ISSUE_TEXT: Record<GradingIssueCode, string> = {
  EMPTY: 'ต้องมีอย่างน้อย 1 เกรด',
  NOT_DESCENDING: 'คะแนนขั้นต่ำต้องเรียงจากมากไปน้อยและไม่ซ้อนกัน',
  LOWEST_NOT_ZERO_INCLUSIVE: 'เกรดสุดท้ายต้องเริ่มที่ 0 (รวม 0)',
  OUT_OF_RANGE: 'คะแนนต้องอยู่ระหว่าง 0–100',
  DUPLICATE_CODE: 'รหัสเกรดซ้ำ',
};

async function loadScale(db: DbClient | Tx, code: string): Promise<GradingScaleView> {
  const scale = await db.gradingScale.findUnique({
    where: { code },
    include: {
      versions: {
        orderBy: { versionNo: 'desc' },
        include: {
          items: { orderBy: { sortOrder: 'asc' } },
          periods: { select: { id: true, name: true }, orderBy: { name: 'asc' } },
        },
      },
    },
  });
  if (!scale || scale.versions.length === 0) throw new AppError('NOT_FOUND');
  const creators = new Map(
    (
      await db.user.findMany({
        where: {
          id: { in: scale.versions.map((v) => v.createdById).filter((x): x is string => !!x) },
        },
        select: { id: true, displayName: true },
      })
    ).map((u) => [u.id, u.displayName]),
  );
  const history = scale.versions.map((v): GradingVersionView => ({
    id: v.id,
    versionNo: v.versionNo,
    note: v.note,
    createdAt: v.createdAt.toISOString(),
    createdByName: v.createdById ? (creators.get(v.createdById) ?? null) : null,
    items: v.items.map((i) => ({
      code: i.code,
      label: i.label,
      minScore: i.minScore.toString(),
      minInclusive: i.minInclusive,
    })),
    usedByPeriods: v.periods,
  }));
  return { code: scale.code, name: scale.name, current: history[0]!, history };
}

export const getGradingScale = (db: DbClient, code = 'DEFAULT') => loadScale(db, code);

export const newVersionInput = z.object({
  basedOnVersionNo: z.number().int().min(1),
  note: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => v || undefined),
  items: z
    .array(
      z.object({
        code: z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z0-9+-]{1,10}$/, 'รหัสเกรดใช้ A-Z 0-9 + - ไม่เกิน 10 ตัว'),
        label: z.string().trim().min(1, 'กรุณากรอกความหมาย').max(50),
        minScore: z
          .string()
          .trim()
          .regex(/^\d{1,3}(\.\d{1,4})?$/, 'คะแนนต้องเป็นตัวเลข 0–100'),
        minInclusive: z.boolean(),
      }),
    )
    .max(20),
});

/**
 * A grading change is a new version (Spec §5.5). Periods pin a version when they open, so this only
 * affects periods opened afterwards. Two edits from the same base: the second gets 409.
 */
export async function createGradingVersion(
  db: DbClient,
  ctx: AuthContext,
  code: string,
  raw: unknown,
): Promise<GradingVersionView> {
  const input = parseInput(newVersionInput, raw);
  const issues = validateGradingScale(input.items);
  if (issues.length) {
    const details: Record<string, string[]> = {};
    for (const i of issues) {
      const key = i.index === undefined ? 'items' : `items.${i.index}`;
      (details[key] ??= []).push(ISSUE_TEXT[i.code]);
    }
    throw new AppError('VALIDATION', 'เกณฑ์เกรดไม่ถูกต้อง', details);
  }
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`grading:${code}`}))`;
    const scale = await tx.gradingScale.findUnique({ where: { code } });
    if (!scale) throw new AppError('NOT_FOUND');
    const before = await loadScale(tx, code);
    if (before.current.versionNo !== input.basedOnVersionNo) throw new AppError('VERSION_CONFLICT');
    const created = await tx.gradingScaleVersion.create({
      data: {
        scaleId: scale.id,
        versionNo: before.current.versionNo + 1,
        note: input.note ?? null,
        createdById: ctx.userId,
        items: {
          create: input.items.map((i, sortOrder) => ({
            sortOrder,
            code: i.code,
            label: i.label,
            minScore: i.minScore,
            minInclusive: i.minInclusive,
          })),
        },
      },
    });
    await writeAudit(tx, {
      userId: ctx.userId,
      action: 'GRADING_SCALE_VERSION_CREATE',
      module: 'grading',
      recordId: created.id,
      previousValue: { versionNo: before.current.versionNo, items: before.current.items },
      newValue: { versionNo: created.versionNo, items: input.items },
      reason: input.note,
    });
    return (await loadScale(tx, code)).current;
  });
}
