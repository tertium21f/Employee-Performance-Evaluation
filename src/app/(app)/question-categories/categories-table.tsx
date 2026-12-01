'use client';

import { ArrowDown, ArrowUp, MoreHorizontal, Pencil, Plus, Power, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmAction } from '@/components/confirm-action';
import { ActiveBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ApiError, apiFetch } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';
import type { CategoryItem } from '@/modules/questions/categories';
import { CategoryFormDialog } from './category-form-dialog';

type Pending = { kind: 'toggle' | 'delete'; item: CategoryItem } | null;

export function CategoriesTable(props: {
  items: CategoryItem[];
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<CategoryItem | 'new' | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState(false);

  const call = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      toast.success(th.common.saved);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : th.errors.unexpected);
    } finally {
      setBusy(false);
    }
  };

  const move = (index: number, delta: number) => {
    const ids = props.items.map((c) => c.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    void call(() =>
      apiFetch('/api/v1/question-categories/order', { method: 'PUT', json: { ids } }),
    );
  };

  const run = () => {
    if (!pending) return;
    const { kind, item } = pending;
    setPending(null);
    void call(() =>
      kind === 'delete'
        ? apiFetch(`/api/v1/question-categories/${item.id}`, { method: 'DELETE' })
        : apiFetch(`/api/v1/question-categories/${item.id}`, {
            method: 'PATCH',
            json: { version: item.version, isActive: !item.isActive },
          }),
    );
  };

  return (
    <div className="grid gap-4">
      {props.canCreate && (
        <div>
          <Button onClick={() => setEditing('new')}>
            <Plus />
            เพิ่มหมวดหมู่
          </Button>
        </div>
      )}
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-24">ลำดับ</TableHead>
              <TableHead>รหัส</TableHead>
              <TableHead>ชื่อหมวดหมู่</TableHead>
              <TableHead>คำถาม</TableHead>
              <TableHead>{th.common.status}</TableHead>
              <TableHead>
                <span className="sr-only">{th.common.actions}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {props.items.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                  {th.common.empty}
                </TableCell>
              </TableRow>
            )}
            {props.items.map((c, i) => (
              <TableRow key={c.id}>
                <TableCell>
                  {props.canEdit ? (
                    <div className="flex">
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={busy || i === 0}
                        aria-label={`เลื่อน ${c.name} ขึ้น`}
                        onClick={() => move(i, -1)}
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={busy || i === props.items.length - 1}
                        aria-label={`เลื่อน ${c.name} ลง`}
                        onClick={() => move(i, 1)}
                      >
                        <ArrowDown />
                      </Button>
                    </div>
                  ) : (
                    i + 1
                  )}
                </TableCell>
                <TableCell className="font-mono text-xs">{c.code}</TableCell>
                <TableCell className="font-medium">{c.name}</TableCell>
                <TableCell>{c.questionCount}</TableCell>
                <TableCell>
                  <ActiveBadge active={c.isActive} />
                </TableCell>
                <TableCell>
                  {(props.canEdit || props.canDelete) && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`${th.common.actions} ${c.code}`}
                        >
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {props.canEdit && (
                          <DropdownMenuItem onSelect={() => setEditing(c)}>
                            <Pencil />
                            {th.common.edit}
                          </DropdownMenuItem>
                        )}
                        {props.canDelete && (
                          <>
                            <DropdownMenuItem
                              onSelect={() => setPending({ kind: 'toggle', item: c })}
                            >
                              <Power />
                              {c.isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              variant="destructive"
                              onSelect={() => setPending({ kind: 'delete', item: c })}
                            >
                              <Trash2 />
                              {th.common.delete}
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {editing && (
        <CategoryFormDialog
          category={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      )}
      <ConfirmAction
        open={!!pending}
        onOpenChange={(o) => !o && setPending(null)}
        title={
          pending?.kind === 'delete'
            ? `ลบหมวดหมู่ ${pending.item.name}?`
            : `${pending?.item.isActive ? 'ปิด' : 'เปิด'}ใช้งานหมวดหมู่ ${pending?.item.name ?? ''}?`
        }
        description={
          pending?.kind === 'delete'
            ? 'ลบได้เฉพาะหมวดหมู่ที่ยังไม่มีคำถาม'
            : 'หมวดหมู่ที่ปิดใช้งานจะไม่แสดงเป็นตัวเลือกเมื่อสร้างคำถามใหม่'
        }
        onConfirm={run}
      />
    </div>
  );
}
