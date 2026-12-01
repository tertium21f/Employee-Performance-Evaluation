import { requirePageUser } from '@/modules/auth/session';
import { EmployeeForm } from '../employee-form';
import { loadOrgOptions } from '../org-options';

export default async function NewEmployeePage() {
  await requirePageUser('employee.create');
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">เพิ่มพนักงาน</h1>
        <p className="text-sm text-muted-foreground">กำหนดหัวหน้างานได้หลังบันทึกข้อมูลพนักงาน</p>
      </div>
      <EmployeeForm employee={null} options={await loadOrgOptions()} canEdit canDelete={false} />
    </div>
  );
}
