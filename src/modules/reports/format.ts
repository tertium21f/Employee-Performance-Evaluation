import { formatThaiDate } from '@/lib/dates';
import { formatThaiDateTime } from '@/modules/evaluations/timeline-format';
import { EVALUATION_STATUS_LABEL } from '@/modules/periods/labels';
import type { ColumnType } from './types';

/** Client-safe: one report cell as text. */
export function formatCell(
  value: string | number | null | undefined,
  type: ColumnType,
  precision = 2,
): string {
  if (value === null || value === undefined || value === '') return '—';
  switch (type) {
    case 'score':
      return Number(value).toFixed(precision);
    case 'percent':
      return `${Number(value).toFixed(precision)}%`;
    case 'date':
      return formatThaiDate(String(value));
    case 'datetime':
      return formatThaiDateTime(String(value));
    case 'status':
      return (
        EVALUATION_STATUS_LABEL[value as keyof typeof EVALUATION_STATUS_LABEL] ?? String(value)
      );
    default:
      return String(value);
  }
}
