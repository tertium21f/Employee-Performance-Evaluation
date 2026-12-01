import type { GradeItem, GradingIssueCode } from './grade';

/** Client-safe helpers for the grading screen. */

export const ISSUE_TEXT: Record<GradingIssueCode, string> = {
  EMPTY: 'ต้องมีอย่างน้อย 1 เกรด',
  NOT_DESCENDING: 'คะแนนขั้นต่ำต้องเรียงจากมากไปน้อยและไม่ซ้อนกัน',
  LOWEST_NOT_ZERO_INCLUSIVE: 'เกรดสุดท้ายต้องเริ่มที่ 0 (รวม 0)',
  OUT_OF_RANGE: 'คะแนนต้องอยู่ระหว่าง 0–100',
  DUPLICATE_CODE: 'รหัสเกรดซ้ำ',
};

const n = (v: string) => String(Number(v));

/**
 * The score range of band `index` in words, e.g. "มากกว่า 95", "90–95", "80 ถึงน้อยกว่า 90".
 * A band runs from its own threshold up to the threshold of the band above it; it includes that
 * upper threshold only when the band above starts *after* it (exclusive).
 */
export function describeBand(items: GradeItem[], index: number): string {
  const item = items[index]!;
  const above = items[index - 1];
  const low = n(item.minScore);
  if (!above) return item.minInclusive ? `${low} ขึ้นไป` : `มากกว่า ${low}`;
  const high = n(above.minScore);
  const topIncluded = !above.minInclusive;
  const isFloor = index === items.length - 1 && Number(item.minScore) === 0 && item.minInclusive;
  if (isFloor) return topIncluded ? `ไม่เกิน ${high}` : `น้อยกว่า ${high}`;
  const from = item.minInclusive ? low : `มากกว่า ${low}`;
  if (topIncluded) return item.minInclusive ? `${low}–${high}` : `${from} ถึง ${high}`;
  return `${from} ถึงน้อยกว่า ${high}`;
}
