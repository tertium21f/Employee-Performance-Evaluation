import { Badge } from '@/components/ui/badge';

const LABEL = { ACTIVE: 'Active', INACTIVE: 'Inactive', RESIGNED: 'Resigned' } as const;

export function EmployeeStatusBadge({ status }: { status: keyof typeof LABEL }) {
  if (status === 'ACTIVE')
    return (
      <Badge className="bg-primary/10 text-primary hover:bg-primary/10">{LABEL[status]}</Badge>
    );
  if (status === 'RESIGNED') return <Badge variant="secondary">{LABEL[status]}</Badge>;
  return <Badge variant="outline">{LABEL[status]}</Badge>;
}
