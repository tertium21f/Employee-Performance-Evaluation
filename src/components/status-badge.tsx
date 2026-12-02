import { Badge } from '@/components/ui/badge';
import { th } from '@/lib/i18n/th';

export function ActiveBadge({ active }: { active: boolean }) {
  return active ? (
    <Badge className="bg-primary/10 text-primary hover:bg-primary/10">{th.common.active}</Badge>
  ) : (
    <Badge variant="outline">{th.common.inactive}</Badge>
  );
}
