import { History } from 'lucide-react';
import { EmptyState } from '@/components/states/empty-state';
import { EmployeeStatusBadge } from '@/components/employee-status-badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { prisma } from '@/lib/db';
import { requirePageUser } from '@/modules/auth/session';
import { getEmployee } from '@/modules/organization/employees';
import { supervisorHistory } from '@/modules/organization/supervisors';
import { can } from '@/modules/rbac/policy';
import { AppError } from '@/lib/errors';
import { notFound } from 'next/navigation';
import { EmployeeForm } from '../employee-form';
import { loadOrgOptions } from '../org-options';
import { EmployeeAvatar } from './employee-avatar';
import { SupervisorsPanel } from './supervisors-panel';

export default async function EmployeeDetailPage({ params }: PageProps<'/employees/[id]'>) {
  const ctx = await requirePageUser('employee.view');
  const { id } = await params;
  const employee = await getEmployee(prisma, ctx, id).catch((e: unknown) => {
    if (e instanceof AppError && e.code === 'NOT_FOUND') notFound();
    throw e;
  });
  const [options, history] = await Promise.all([
    loadOrgOptions({ departmentId: employee.department.id, positionId: employee.position.id }),
    supervisorHistory(prisma, ctx, id),
  ]);
  const canEdit = can(ctx, 'employee.edit');

  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-4">
        <EmployeeAvatar employee={employee} canEdit={canEdit} />
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold tracking-tight">
            {employee.firstName} {employee.lastName}
            {employee.nickname ? ` (${employee.nickname})` : ''}
          </h1>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span className="font-mono">{employee.employeeCode}</span>·
            <span>{employee.department.name}</span>·<span>{employee.position.name}</span>
            <EmployeeStatusBadge status={employee.status} />
          </p>
        </div>
      </div>
      <Tabs defaultValue="info">
        <TabsList>
          <TabsTrigger value="info">ข้อมูลพนักงาน</TabsTrigger>
          <TabsTrigger value="supervisors">หัวหน้างาน</TabsTrigger>
          <TabsTrigger value="history">ประวัติการประเมิน</TabsTrigger>
        </TabsList>
        <TabsContent value="info" className="pt-2">
          <EmployeeForm
            key={employee.version}
            employee={employee}
            options={options}
            canEdit={canEdit}
            canDelete={can(ctx, 'employee.delete')}
          />
        </TabsContent>
        <TabsContent value="supervisors" className="pt-2">
          <SupervisorsPanel employee={employee} history={history} canEdit={canEdit} />
        </TabsContent>
        <TabsContent value="history" className="pt-2">
          <EmptyState
            icon={History}
            title="ยังไม่มีประวัติการประเมิน"
            description="ประวัติการประเมินจะแสดงที่นี่เมื่อเริ่มใช้งานรอบประเมิน (Phase 2)"
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
