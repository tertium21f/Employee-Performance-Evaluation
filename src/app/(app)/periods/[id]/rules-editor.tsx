'use client';

import { Loader2, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ApiError, apiFetch } from '@/lib/api-client';
import { th } from '@/lib/i18n/th';
import type { RuleItem } from '@/modules/periods/setup';

export interface VersionOption {
  id: string;
  templateCode: string;
  templateName: string;
  versionNo: number;
}
interface Option {
  id: string;
  name: string;
}
interface Row {
  key: string;
  departmentId: string;
  positionId: string;
  templateVersionId: string;
}

const ALL = 'all';

export function RulesEditor({
  periodId,
  version,
  rules,
  departments,
  positions,
  versions,
  editable,
}: {
  periodId: string;
  version: number;
  rules: RuleItem[];
  departments: Option[];
  positions: Option[];
  versions: VersionOption[];
  editable: boolean;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(() =>
    rules.map((r) => ({
      key: r.id,
      departmentId: r.departmentId ?? ALL,
      positionId: r.positionId ?? ALL,
      templateVersionId: r.templateVersionId,
    })),
  );
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  // a rule may point at a version archived after it was saved: keep it selectable/visible
  const options: VersionOption[] = [
    ...versions,
    ...rules
      .filter((r) => !versions.some((v) => v.id === r.templateVersionId))
      .map((r) => ({
        id: r.templateVersionId,
        templateCode: '',
        templateName: `${r.templateName} (เก็บถาวรแล้ว)`,
        versionNo: r.versionNo,
      })),
  ];
  const set = (key: string, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const save = async () => {
    setBusy(true);
    setErrors({});
    try {
      await apiFetch(`/api/v1/periods/${periodId}/rules`, {
        method: 'PUT',
        json: {
          version,
          rules: rows.map((r) => ({
            departmentId: r.departmentId === ALL ? null : r.departmentId,
            positionId: r.positionId === ALL ? null : r.positionId,
            templateVersionId: r.templateVersionId,
          })),
        },
      });
      toast.success(th.common.saved);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.details ?? {});
        toast.error(err.message);
        if (err.code === 'VERSION_CONFLICT') router.refresh();
      } else toast.error(th.errors.unexpected);
    } finally {
      setBusy(false);
    }
  };
  const err = (i: number) =>
    errors[`rules.${i}`]?.[0] ??
    errors[`rules.${i}.templateVersionId`]?.[0] ??
    errors[`rules.${i}.departmentId`]?.[0] ??
    errors[`rules.${i}.positionId`]?.[0];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Template ของรอบนี้</CardTitle>
        <CardDescription>
          ใช้ตอน Auto Assign: กฎที่ตรง<strong>ตำแหน่ง</strong>ก่อน แล้วจึง<strong>แผนก</strong> และสุดท้ายกฎ
          “ทุกแผนก/ทุกตำแหน่ง” — เปลี่ยน Template รายคนได้ที่แท็บผู้เข้าร่วม
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {rows.length === 0 && (
          <p className="text-sm text-muted-foreground">
            ยังไม่มีกฎ — เพิ่มอย่างน้อย 1 กฎเพื่อให้ Auto Assign เลือก Template ได้
          </p>
        )}
        {rows.map((r, i) => (
          <div
            key={r.key}
            className="grid gap-2 rounded-md border p-3 md:grid-cols-[1fr_1fr_2fr_auto] md:items-start"
            data-testid="rule-row"
          >
            <Select
              value={r.departmentId}
              disabled={!editable}
              onValueChange={(v) => set(r.key, { departmentId: v })}
            >
              <SelectTrigger aria-label={`แผนก กฎที่ ${i + 1}`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>ทุกแผนก</SelectItem>
                {departments.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={r.positionId}
              disabled={!editable}
              onValueChange={(v) => set(r.key, { positionId: v })}
            >
              <SelectTrigger aria-label={`ตำแหน่ง กฎที่ ${i + 1}`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>ทุกตำแหน่ง</SelectItem>
                {positions.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="grid gap-1">
              <Select
                value={r.templateVersionId}
                disabled={!editable}
                onValueChange={(v) => set(r.key, { templateVersionId: v })}
              >
                <SelectTrigger aria-label={`Template กฎที่ ${i + 1}`} className="w-full">
                  <SelectValue placeholder="เลือกแบบประเมิน (เผยแพร่แล้ว)" />
                </SelectTrigger>
                <SelectContent>
                  {options.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.templateName} v{v.versionNo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {err(i) && <p className="text-sm text-destructive">{err(i)}</p>}
            </div>
            {editable && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`ลบกฎที่ ${i + 1}`}
                onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
              >
                <Trash2 />
              </Button>
            )}
          </div>
        ))}
        {editable && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setRows((rs) => [
                  ...rs,
                  {
                    key: crypto.randomUUID(),
                    departmentId: ALL,
                    positionId: ALL,
                    templateVersionId: '',
                  },
                ])
              }
            >
              <Plus />
              เพิ่มกฎ
            </Button>
            <Button type="button" disabled={busy} onClick={() => void save()}>
              {busy && <Loader2 className="animate-spin" />}
              บันทึก Template ของรอบ
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
