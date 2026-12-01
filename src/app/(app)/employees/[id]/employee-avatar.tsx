import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import type { EmployeeDetail } from '@/modules/organization/employees';

/** Placeholder until profile photos land (Task 8 replaces this with upload support). */
export function EmployeeAvatar({ employee }: { employee: EmployeeDetail; canEdit: boolean }) {
  return (
    <Avatar className="size-16">
      <AvatarFallback className="bg-primary/10 text-lg text-primary">
        {employee.firstName.charAt(0)}
      </AvatarFallback>
    </Avatar>
  );
}
