import { describe, expect, it } from 'vitest';
import { describeEntry } from '@/modules/evaluations/timeline-format';
import type { TimelineEntry } from '@/modules/evaluations/review-read';

const e = (p: Partial<TimelineEntry>): TimelineEntry => ({
  at: '2026-12-01T03:00:00.000Z',
  kind: 'STATUS',
  from: null,
  to: 'PENDING',
  actorName: 'HR',
  reason: null,
  ...p,
});

describe('describeEntry', () => {
  it.each([
    [e({ from: null, to: 'PENDING' }), 'สร้างแบบประเมิน'],
    [e({ from: 'PENDING', to: 'IN_PROGRESS' }), 'เริ่มประเมิน'],
    [e({ from: 'RETURNED', to: 'IN_PROGRESS' }), 'เริ่มแก้ไขตามที่ส่งกลับ'],
    [e({ from: 'IN_PROGRESS', to: 'SUBMITTED' }), 'ส่งแบบประเมิน'],
    [e({ from: 'SUBMITTED', to: 'UNDER_REVIEW' }), 'เริ่มตรวจ'],
    [e({ kind: 'APPROVE', from: 'UNDER_REVIEW', to: 'APPROVED' }), 'อนุมัติ'],
    [e({ kind: 'RETURN', from: 'UNDER_REVIEW', to: 'RETURNED', reason: 'แก้ FEFO' }), 'ส่งกลับแก้ไข'],
    [e({ kind: 'REOPEN', from: 'APPROVED', to: 'RETURNED', reason: 'x' }), 'เปิดแก้ไขผลที่อนุมัติแล้ว'],
    [e({ from: 'IN_PROGRESS', to: 'CANCELLED', reason: 'ลาออก' }), 'ยกเลิก'],
  ])('%#', (entry, title) => {
    expect(describeEntry(entry).title).toBe(title);
  });

  it('carries the reason when there is one', () => {
    expect(
      describeEntry(e({ kind: 'RETURN', from: 'UNDER_REVIEW', to: 'RETURNED', reason: 'แก้ FEFO' })),
    ).toEqual({ title: 'ส่งกลับแก้ไข', detail: 'เหตุผล: แก้ FEFO' });
    expect(describeEntry(e({ from: 'PENDING', to: 'IN_PROGRESS' })).detail).toBeNull();
  });
});
