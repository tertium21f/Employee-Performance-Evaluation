'use client';

import { X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiFetch } from '@/lib/api-client';

export interface PickedEmployee {
  id: string;
  label: string;
}
interface Row {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  status: string;
}

/** Searches employees the current user may see; excludes `excludeId` (e.g. the employee themself). */
export function EmployeePicker({
  id,
  value,
  onChange,
  excludeId,
}: {
  id: string;
  value: PickedEmployee | null;
  onChange: (v: PickedEmployee | null) => void;
  excludeId?: string;
}) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Row[]>([]);

  const search = async (text: string) => {
    setQ(text);
    if (!text.trim()) return setRows([]);
    try {
      const res = await apiFetch<{ data: Row[] }>(
        `/api/v1/employees?pageSize=10&status=ACTIVE&search=${encodeURIComponent(text.trim())}`,
      );
      setRows(res.data.filter((r) => r.id !== excludeId));
    } catch {
      setRows([]);
    }
  };

  if (value) {
    return (
      <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
        <span>{value.label}</span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="นำออก"
          onClick={() => onChange(null)}
        >
          <X />
        </Button>
      </div>
    );
  }
  return (
    <div className="grid gap-1">
      <Input
        id={id}
        placeholder="ค้นหารหัสหรือชื่อพนักงาน"
        value={q}
        onChange={(e) => void search(e.target.value)}
      />
      {rows.length > 0 && (
        <ul className="max-h-48 overflow-y-auto rounded-md border text-sm" role="listbox">
          {rows.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                className="w-full px-3 py-2 text-left hover:bg-muted"
                onClick={() => {
                  onChange({ id: r.id, label: `${r.employeeCode} ${r.firstName} ${r.lastName}` });
                  setRows([]);
                  setQ('');
                }}
              >
                {r.employeeCode} {r.firstName} {r.lastName}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
