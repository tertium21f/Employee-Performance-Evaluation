import { Badge } from '@/components/ui/badge';
import { PERIOD_STATUS_LABEL, type PeriodStatusValue } from '@/modules/periods/labels';

export function PeriodStatusBadge({ status }: { status: PeriodStatusValue }) {
  if (status === 'OPEN')
    return (
      <Badge className="bg-primary/10 text-primary hover:bg-primary/10">
        {PERIOD_STATUS_LABEL[status]}
      </Badge>
    );
  if (status === 'DRAFT') return <Badge variant="secondary">{PERIOD_STATUS_LABEL[status]}</Badge>;
  return <Badge variant="outline">{PERIOD_STATUS_LABEL[status]}</Badge>;
}
