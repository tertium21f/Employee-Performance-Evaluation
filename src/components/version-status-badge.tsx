import { Badge } from '@/components/ui/badge';
import { VERSION_STATUS_LABEL, type VersionStatusValue } from '@/modules/templates/labels';

export function VersionStatusBadge({ status }: { status: VersionStatusValue }) {
  if (status === 'PUBLISHED')
    return (
      <Badge className="bg-primary/10 text-primary hover:bg-primary/10">
        {VERSION_STATUS_LABEL[status]}
      </Badge>
    );
  if (status === 'DRAFT') return <Badge variant="secondary">{VERSION_STATUS_LABEL[status]}</Badge>;
  return <Badge variant="outline">{VERSION_STATUS_LABEL[status]}</Badge>;
}
