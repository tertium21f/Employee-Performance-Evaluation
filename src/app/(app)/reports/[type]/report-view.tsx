'use client';

import { ArrowDown, ArrowUp, ArrowUpDown, Download } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useListNavigation } from '@/components/data-table/list-toolbar';
import { Pagination } from '@/components/data-table/pagination';
import { ReportFilters, basisText } from '@/components/reports/report-filters';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { FilterOptions } from '@/modules/reports/facts';
import { formatCell } from '@/modules/reports/format';
import { REPORT_META, type ReportResult, type ReportType } from '@/modules/reports/types';

/** Reports whose rows are evaluation documents link to the read-only history page. */
const LINKS_TO_HISTORY: ReportType[] = ['employee', 'outstanding'];
const NUMERIC = ['number', 'score', 'percent'];

export function ReportView({
  type,
  result,
  options,
  query,
  canExport,
}: {
  type: ReportType;
  result: ReportResult;
  options: FilterOptions;
  query: Record<string, string>;
  canExport: boolean;
}) {
  const router = useRouter();
  const navigate = useListNavigation(usePathname(), { ...query }, router.push);
  const meta = REPORT_META[type];
  const exportQuery = new URLSearchParams(
    Object.entries({ ...query, sort: result.sort ?? undefined, dir: result.dir }).filter(
      (e): e is [string, string] => !!e[1] && e[0] !== 'page' && e[0] !== 'pageSize',
    ),
  ).toString();

  const sortBy = (key: string) =>
    navigate({
      sort: key,
      dir: result.sort === key && result.dir === 'asc' ? 'desc' : 'asc',
      page: undefined,
    });

  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{result.title}</h1>
          <p className="text-sm text-muted-foreground">{result.description}</p>
        </div>
        {canExport && (
          <Button asChild variant="outline" className="min-h-11 md:min-h-9">
            <a href={`/api/v1/reports/${type}/export.xlsx?${exportQuery}`} download>
              <Download />
              Export Excel
            </a>
          </Button>
        )}
      </div>

      <ReportFilters
        options={options}
        query={query}
        onChange={(patch) => navigate({ ...patch, page: undefined })}
        hidePeriod={meta.ignores?.includes('periodId')}
        showApprovedOnly={result.scored}
      />
      {result.scored && (
        <p className="-mt-2 text-xs text-muted-foreground">{basisText(result.basis)}</p>
      )}

      <div className="overflow-x-auto rounded-lg border" data-testid="report-table">
        <table className="w-full text-sm">
          <thead className="bg-muted">
            <tr>
              {result.columns.map((c, i) => {
                const active = result.sort === c.key;
                const sortable = c.sortable !== false;
                const Icon = !active ? ArrowUpDown : result.dir === 'asc' ? ArrowUp : ArrowDown;
                return (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={
                      active ? (result.dir === 'asc' ? 'ascending' : 'descending') : undefined
                    }
                    className={cn(
                      'px-3 py-2 font-medium whitespace-nowrap',
                      NUMERIC.includes(c.type) ? 'text-right' : 'text-left',
                      i === 0 && 'sticky left-0 z-10 bg-muted',
                    )}
                  >
                    {sortable ? (
                      <button
                        type="button"
                        className="inline-flex min-h-8 items-center gap-1 hover:underline"
                        onClick={() => sortBy(c.key)}
                      >
                        {c.header}
                        <Icon className={cn('size-3.5', !active && 'text-muted-foreground')} />
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {result.rows.length === 0 ? (
              <tr>
                <td
                  colSpan={result.columns.length}
                  className="h-24 text-center text-muted-foreground"
                >
                  ไม่มีข้อมูลในเงื่อนไขนี้
                </td>
              </tr>
            ) : (
              result.rows.map((r, ri) => (
                <tr key={String(r.id ?? ri)} className="border-t" data-testid="report-row">
                  {result.columns.map((c, i) => {
                    const text = formatCell(r[c.key], c.type, result.precision);
                    return (
                      <td
                        key={c.key}
                        className={cn(
                          'px-3 py-2 whitespace-nowrap',
                          NUMERIC.includes(c.type) ? 'text-right tabular-nums' : 'text-left',
                          i === 0 && 'sticky left-0 bg-background',
                        )}
                      >
                        {i === 0 && LINKS_TO_HISTORY.includes(type) && r.id ? (
                          <Link href={`/history/${r.id}`} className="hover:underline">
                            {text}
                          </Link>
                        ) : (
                          text
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Pagination
        page={result.page}
        pageSize={result.pageSize}
        total={result.total}
        onPageChange={(page) => navigate({ page })}
      />
    </div>
  );
}
