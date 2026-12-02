import { cookies } from 'next/headers';
import { AppSidebar } from '@/components/layout/app-sidebar';
import { visibleNav } from '@/components/layout/nav-config';
import { Topbar } from '@/components/layout/topbar';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { TooltipProvider } from '@/components/ui/tooltip';
import { prisma } from '@/lib/db';
import { requirePageUser } from '@/modules/auth/session';
import { getSetting } from '@/modules/settings/service';

export default async function AppLayout({ children }: LayoutProps<'/'>) {
  const ctx = await requirePageUser();
  const [companyName, logoPath] = await Promise.all([
    getSetting(prisma, 'company.name'),
    getSetting(prisma, 'company.logoPath'),
  ]);
  const sidebarOpen = (await cookies()).get('sidebar_state')?.value !== 'false';
  return (
    <TooltipProvider delayDuration={0}>
      <SidebarProvider defaultOpen={sidebarOpen}>
        <AppSidebar sections={visibleNav(ctx)} brand={{ companyName, logoVersion: logoPath }} />
        <SidebarInset>
          <Topbar displayName={ctx.displayName} username={ctx.username} />
          <div className="mx-auto w-full max-w-screen-2xl flex-1 p-4 md:p-6">{children}</div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
