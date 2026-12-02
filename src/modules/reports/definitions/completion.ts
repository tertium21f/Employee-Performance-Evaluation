import { countStatuses, groupBy, isOverdue } from '../aggregate';
import type { ReportDefinition } from '../registry';

export const completionReport: ReportDefinition = {
  type: 'completion',
  build: ({ facts, precision, today }) => ({
    columns: [
      { key: 'evaluatorName', header: 'ผู้ประเมิน', type: 'text' },
      { key: 'total', header: 'ทั้งหมด', type: 'number' },
      { key: 'notStarted', header: 'ยังไม่เริ่ม', type: 'number' },
      { key: 'inProgress', header: 'กำลังประเมิน', type: 'number' },
      { key: 'awaitingApproval', header: 'รออนุมัติ', type: 'number' },
      { key: 'approved', header: 'อนุมัติแล้ว', type: 'number' },
      { key: 'completionRate', header: '% เสร็จ', type: 'percent' },
      { key: 'overdue', header: 'เลยกำหนด', type: 'number' },
    ],
    rows: [...groupBy(facts, (f) => f.evaluatorUserId)].map(([evaluatorUserId, list]) => {
      const c = countStatuses(list, precision);
      return {
        id: evaluatorUserId,
        evaluatorName: list[0]!.evaluatorName,
        total: c.total,
        notStarted: c.notStarted,
        inProgress: c.inProgress,
        awaitingApproval: c.awaitingApproval,
        approved: c.approved,
        completionRate: c.completionRate,
        overdue: list.filter((f) => isOverdue(f, today)).length,
      };
    }),
  }),
};
