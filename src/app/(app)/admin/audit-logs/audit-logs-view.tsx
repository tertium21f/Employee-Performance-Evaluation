'use client';

import { Download } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { SearchBox, useListNavigation } from '@/components/data-table/list-toolbar';
import { Pagination } from '@/components/data-table/pagination';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { diffValues } from '@/modules/audit/diff';
import { auditExportState } from '@/modules/audit/limits';
import type { AuditItem } from '@/modules/audit/read';
import { formatThaiDateTime } from '@/modules/evaluations/timeline-format';

const ALL = '__all';
const show = (v: unknown) =>
  v === undefined ? '—' : typeof v === 'string' ? v : JSON.stringify(v);

function Pick(props: {
  label: string;
  value?: string;
  options: { value: string; label: string }[];
  onChange: (v: string | undefined) => void;
}) {
  return (
    <Select
      value={props.value ?? ALL}
      onValueChange={(v) => props.onChange(v === ALL ? undefined : v)}
    >
      <SelectTrigger className="w-full md:w-48" aria-label={props.label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>
          {/^[A-Za-z]/.test(props.label) ? `ทุก ${props.label}` : `ทุก${props.label}`}
        </SelectItem>
        {props.options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Detail({ item }: { item: AuditItem }) {
  const { changes, truncated } = diffValues(item.previousValue, item.newValue);
  return (
    <div className="grid gap-4 px-4 pb-6 text-sm">
      <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1">
        <dt className="text-muted-foreground">เวลา</dt>
        <dd>{formatThaiDateTime(item.createdAt)}</dd>
        <dt className="text-muted-foreground">ผู้ใช้</dt>
        <dd>{item.user ? `${item.user.displayName} (${item.user.username})` : 'ระบบ'}</dd>
        <dt className="text-muted-foreground">Module</dt>
        <dd>{item.module}</dd>
        <dt className="text-muted-foreground">Record ID</dt>
        <dd className="font-mono text-xs break-all">{item.recordId ?? '—'}</dd>
        <dt className="text-muted-foreground">เหตุผล</dt>
        <dd className="whitespace-pre-line">{item.reason ?? '—'}</dd>
        <dt className="text-muted-foreground">IP</dt>
        <dd>{item.ip ?? '—'}</dd>
      </dl>
      <section className="grid gap-2">
        <h3 className="font-medium">สิ่งที่เปลี่ยน</h3>
        {truncated > 0 && (
          <p className="text-xs text-muted-foreground">
            แสดง {changes.length} จาก {truncated} รายการ — ดูค่าเต็มใน JSON ด้านล่าง
          </p>
        )}
        {changes.length === 0 ? (
          <p className="text-muted-foreground">ไม่มีค่าที่เปลี่ยน</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-xs" data-testid="audit-changes">
              <thead className="bg-muted">
                <tr>
                  <th className="px-2 py-1 text-left font-medium">ฟิลด์</th>
                  <th className="px-2 py-1 text-left font-medium">ก่อน</th>
                  <th className="px-2 py-1 text-left font-medium">หลัง</th>
                </tr>
              </thead>
              <tbody>
                {changes.map((c) => (
                  <tr key={c.path} className="border-t align-top">
                    <td className="px-2 py-1 font-mono">{c.path || '(ค่า)'}</td>
                    <td className="max-w-48 px-2 py-1 break-all">{show(c.before)}</td>
                    <td className="max-w-48 px-2 py-1 break-all">{show(c.after)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {(['previousValue', 'newValue'] as const).map((k) => (
        <section key={k} className="grid gap-1">
          <h3 className="font-medium">
            {k === 'previousValue' ? 'ค่าก่อน (ทั้งหมด)' : 'ค่าใหม่ (ทั้งหมด)'}
          </h3>
          <pre className="max-h-64 overflow-auto rounded-md bg-muted p-2 text-xs whitespace-pre-wrap break-all">
            {item[k] === null || item[k] === undefined ? '—' : JSON.stringify(item[k], null, 2)}
          </pre>
        </section>
      ))}
    </div>
  );
}

export function AuditLogsView({
  result,
  options,
  query,
  canExport,
}: {
  result: { items: AuditItem[]; total: number; page: number; pageSize: number };
  options: { modules: string[]; actions: string[]; users: { id: string; name: string }[] };
  query: Record<string, string>;
  canExport: boolean;
}) {
  const router = useRouter();
  const navigate = useListNavigation(usePathname(), { ...query }, router.push);
  const [open, setOpen] = useState<AuditItem | null>(null);
  // a 400 behind a download link would be saved as a broken .xlsx: decide before linking (I5)
  const exportState = auditExportState(result.total);
  const set = (patch: Record<string, string | undefined>) =>
    navigate({ ...patch, page: undefined });
  const exportQs = new URLSearchParams(
    Object.entries(query).filter(([k, v]) => v && k !== 'page' && k !== 'pageSize'),
  ).toString();

  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-end">
        <div className="grid gap-1">
          <Label htmlFor="audit-from" className="text-xs">
            ตั้งแต่วันที่
          </Label>
          <Input
            id="audit-from"
            type="date"
            className="md:w-40"
            value={query.from ?? ''}
            onChange={(e) => set({ from: e.target.value || undefined })}
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="audit-to" className="text-xs">
            ถึงวันที่
          </Label>
          <Input
            id="audit-to"
            type="date"
            className="md:w-40"
            value={query.to ?? ''}
            onChange={(e) => set({ to: e.target.value || undefined })}
          />
        </div>
        <Pick
          label="ผู้ใช้"
          value={query.userId}
          options={options.users.map((u) => ({ value: u.id, label: u.name }))}
          onChange={(userId) => set({ userId })}
        />
        <Pick
          label="Module"
          value={query.module}
          options={options.modules.map((m) => ({ value: m, label: m }))}
          onChange={(module) => set({ module })}
        />
        <Pick
          label="Action"
          value={query.action}
          options={options.actions.map((a) => ({ value: a, label: a }))}
          onChange={(action) => set({ action })}
        />
        <SearchBox
          initial={query.recordId ?? ''}
          placeholder="ค้นหา Record ID"
          onSearch={(recordId) => set({ recordId: recordId || undefined })}
        />
        {canExport &&
          (exportState.allowed ? (
            <Button asChild variant="outline" className="min-h-11 md:ml-auto md:min-h-9">
              <a href={`/api/v1/audit-logs/export.xlsx?${exportQs}`} download>
                <Download />
                Export Excel
              </a>
            </Button>
          ) : (
            <div className="grid gap-1 md:ml-auto md:max-w-64">
              <Button variant="outline" className="min-h-11 md:min-h-9" disabled>
                <Download />
                Export Excel
              </Button>
              <p className="text-xs text-muted-foreground" data-testid="export-hint">
                {exportState.hint}
              </p>
            </div>
          ))}
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted">
            <tr>
              {['เวลา', 'ผู้ใช้', 'Action', 'Module', 'Record ID', 'เหตุผล'].map((h) => (
                <th key={h} className="px-3 py-2 text-left font-medium whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.items.length === 0 ? (
              <tr>
                <td colSpan={6} className="h-24 text-center text-muted-foreground">
                  ไม่พบรายการ
                </td>
              </tr>
            ) : (
              result.items.map((i) => (
                <tr
                  key={i.id}
                  className="cursor-pointer border-t hover:bg-muted/50"
                  data-testid="audit-row"
                  onClick={() => setOpen(i)}
                >
                  <td className="px-3 py-2 whitespace-nowrap">
                    <button
                      type="button"
                      className="text-left hover:underline"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpen(i);
                      }}
                    >
                      {formatThaiDateTime(i.createdAt)}
                    </button>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">{i.user?.displayName ?? 'ระบบ'}</td>
                  <td className="px-3 py-2 font-mono text-xs whitespace-nowrap">{i.action}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{i.module}</td>
                  <td className="max-w-40 truncate px-3 py-2 font-mono text-xs">
                    {i.recordId ?? '—'}
                  </td>
                  <td className="max-w-56 truncate px-3 py-2">{i.reason ?? '—'}</td>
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
      <Sheet open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          {open && (
            <>
              <SheetHeader>
                <SheetTitle className="font-mono">{open.action}</SheetTitle>
                <SheetDescription>รายละเอียดรายการ Audit #{open.id}</SheetDescription>
              </SheetHeader>
              <Detail item={open} />
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
