import type { QuestionTypeValue } from './definition';

export const QUESTION_TYPE_LABEL: Record<QuestionTypeValue, string> = {
  RATING: 'ระดับคะแนน',
  NUMERIC: 'ตัวเลข',
  YES_NO: 'ใช่/ไม่ใช่',
  SINGLE_CHOICE: 'ตัวเลือกเดียว',
  TEXT: 'ข้อความ',
};
