import type { GradeItem } from './grade';

/** Spec §5.5 default: A+ >95, A 90–95, B 80–<90, C 70–<80, D 60–<70, E 50–<60, F <50. */
export const DEFAULT_GRADING_ITEMS: GradeItem[] = [
  { code: 'A+', label: 'ดีเยี่ยม', minScore: '95', minInclusive: false },
  { code: 'A', label: 'ดีมาก', minScore: '90', minInclusive: true },
  { code: 'B', label: 'ดี', minScore: '80', minInclusive: true },
  { code: 'C', label: 'ค่อนข้างดี', minScore: '70', minInclusive: true },
  { code: 'D', label: 'พอใช้', minScore: '60', minInclusive: true },
  { code: 'E', label: 'ต้องปรับปรุง', minScore: '50', minInclusive: true },
  { code: 'F', label: 'ไม่ผ่านเกณฑ์', minScore: '0', minInclusive: true },
];
