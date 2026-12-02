'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PERIOD_TABS, type PeriodTab } from './tabs-config';

/** Tabs kept in `?tab=` so reloads and links land on the same tab. */
export function PeriodTabs({
  tab,
  panels,
}: {
  tab: PeriodTab;
  panels: Record<PeriodTab, React.ReactNode>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  // local state so the highlight moves at once; the URL follows for reloads and links
  const [current, setCurrent] = useState<PeriodTab>(tab);
  // follow the URL when it changes from outside (e.g. a link to ?tab=readiness) without remounting
  const [seen, setSeen] = useState(tab);
  if (tab !== seen) {
    setSeen(tab);
    setCurrent(tab);
  }
  return (
    <Tabs
      className="w-full min-w-0"
      value={current}
      onValueChange={(v) => {
        setCurrent(v as PeriodTab);
        const next = new URLSearchParams(params);
        next.set('tab', v);
        router.replace(`${pathname}?${next}`, { scroll: false });
      }}
    >
      <div className="w-full overflow-x-auto">
        <TabsList className="w-max">
          {PERIOD_TABS.map(([v, label]) => (
            <TabsTrigger key={v} value={v}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      {PERIOD_TABS.map(([v]) => (
        <TabsContent key={v} value={v} className="mt-4">
          {panels[v]}
        </TabsContent>
      ))}
    </Tabs>
  );
}
