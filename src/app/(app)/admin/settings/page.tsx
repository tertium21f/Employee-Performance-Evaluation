import { prisma } from '@/lib/db';
import { requirePageUser } from '@/modules/auth/session';
import { can } from '@/modules/rbac/policy';
import { getSettingsView } from '@/modules/settings/admin';
import { SettingsForm } from './settings-form';

export default async function SettingsPage() {
  const ctx = await requirePageUser('settings.view');
  const view = await getSettingsView(prisma);
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">ตั้งค่าระบบ</h1>
        <p className="text-sm text-muted-foreground">
          ค่าที่ใช้ทั้งระบบ — การเปลี่ยนแปลงทุกครั้งถูกบันทึกใน Audit Log
        </p>
      </div>
      <SettingsForm
        // remount after a save to pick up new versions — but not for a logo change, which would
        // throw away unsaved edits in the rest of the form
        key={JSON.stringify({ ...view.versions, 'company.logoPath': undefined })}
        view={view}
        canEdit={can(ctx, 'settings.edit')}
      />
    </div>
  );
}
