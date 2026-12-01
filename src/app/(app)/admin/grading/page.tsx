import { prisma } from '@/lib/db';
import { requirePageUser } from '@/modules/auth/session';
import { getGradingScale } from '@/modules/grading/admin';
import { can } from '@/modules/rbac/policy';
import { GradingEditor } from './grading-editor';

export default async function GradingPage() {
  const ctx = await requirePageUser('grading.view');
  const scale = await getGradingScale(prisma);
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">เกณฑ์เกรด</h1>
        <p className="text-sm text-muted-foreground">
          เวอร์ชันใหม่มีผลกับรอบการประเมินที่เปิดหลังจากนี้เท่านั้น รอบที่เปิดแล้วใช้เกณฑ์เดิมต่อไป
        </p>
      </div>
      <GradingEditor key={scale.current.id} scale={scale} canManage={can(ctx, 'grading.manage')} />
    </div>
  );
}
