'use client';

import {
  Award,
  Building2,
  CalendarRange,
  ClipboardCheck,
  ClipboardList,
  FileClock,
  FileStack,
  FolderTree,
  Gauge,
  History,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  ScrollText,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar';
import { th } from '@/lib/i18n/th';
import type { NavIconName, NavSection } from './nav-config';

const ICONS: Record<NavIconName, LucideIcon> = {
  dashboard: LayoutDashboard,
  employees: Users,
  departments: Building2,
  positions: FolderTree,
  categories: ListChecks,
  questions: ClipboardList,
  templates: FileStack,
  periods: CalendarRange,
  assignments: UserCog,
  myEvaluations: ClipboardCheck,
  reviews: ShieldCheck,
  history: History,
  reportSummary: Gauge,
  users: Users,
  roles: KeyRound,
  grading: Award,
  settings: Settings,
  audit: ScrollText,
};

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppSidebar({
  sections,
  brand,
}: {
  sections: NavSection[];
  /** company name and logo version from System Settings (§4.14); logo served by /api/v1/settings/logo */
  brand?: { companyName: string; logoVersion: string | null };
}) {
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <Link href="/dashboard" className="flex items-center gap-2 px-2 py-1.5">
          {brand?.logoVersion ? (
            // eslint-disable-next-line @next/next/no-img-element -- served by an authenticated route handler
            <img
              src={`/api/v1/settings/logo?v=${encodeURIComponent(brand.logoVersion)}`}
              alt={brand.companyName}
              className="size-8 shrink-0 rounded-md object-contain"
            />
          ) : (
            <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <FileClock className="size-4" />
            </span>
          )}
          <span className="grid min-w-0 group-data-[collapsible=icon]:hidden">
            <span className="truncate font-semibold">{th.app.shortName}</span>
            {brand?.companyName && (
              <span className="truncate text-xs text-muted-foreground" data-testid="company-name">
                {brand.companyName}
              </span>
            )}
          </span>
        </Link>
      </SidebarHeader>
      <SidebarContent>
        {sections.map((section) => (
          <SidebarGroup key={section.title ?? 'main'}>
            {section.title && <SidebarGroupLabel>{section.title}</SidebarGroupLabel>}
            <SidebarGroupContent>
              <SidebarMenu>
                {section.items.map((item) => {
                  const Icon = ICONS[item.icon];
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        asChild
                        isActive={isActive(pathname, item.href)}
                        tooltip={item.title}
                      >
                        <Link href={item.href} onClick={() => isMobile && setOpenMobile(false)}>
                          <Icon />
                          <span>{item.title}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
