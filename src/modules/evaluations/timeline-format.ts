import type { TimelineEntry } from './review-read';
import type { EvaluationStatus } from './workflow';

/** Client-safe: turns a timeline entry into Thai text (no server imports). */
const TO_TITLE: Record<EvaluationStatus, string> = {
  PENDING: 'สร้างแบบประเมิน',
  IN_PROGRESS: 'เริ่มประเมิน',
  SUBMITTED: 'ส่งแบบประเมิน',
  UNDER_REVIEW: 'เริ่มตรวจ',
  RETURNED: 'ส่งกลับแก้ไข',
  APPROVED: 'อนุมัติ',
  CANCELLED: 'ยกเลิก',
};

export function describeEntry(e: TimelineEntry): { title: string; detail: string | null } {
  const title =
    e.kind === 'REOPEN'
      ? 'เปิดแก้ไขผลที่อนุมัติแล้ว'
      : e.from === 'RETURNED' && e.to === 'IN_PROGRESS'
        ? 'เริ่มแก้ไขตามที่ส่งกลับ'
        : TO_TITLE[e.to];
  return { title, detail: e.reason ? `เหตุผล: ${e.reason}` : null };
}

export const REVISION_TRIGGER_LABEL = {
  SUBMIT: 'ส่งแบบประเมิน',
  RETURN: 'ก่อนส่งกลับแก้ไข',
  REOPEN: 'ก่อนเปิดแก้ไขผลที่อนุมัติ',
} as const;

/** "01/12/2569 10:00" in Bangkok time, for instants (submitted, approved, timeline). */
export const formatThaiDateTime = (iso: string | null | undefined): string =>
  iso
    ? new Date(iso).toLocaleString('th-TH', {
        timeZone: 'Asia/Bangkok',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';
