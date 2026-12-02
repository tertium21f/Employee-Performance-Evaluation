'use client';

import { Search } from 'lucide-react';
import { useState } from 'react';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { th } from '@/lib/i18n/th';

export function SearchBox({
  initial,
  placeholder,
  onSearch,
}: {
  initial: string;
  placeholder: string;
  onSearch: (value: string) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <form
      className="relative flex-1"
      onSubmit={(e) => {
        e.preventDefault();
        onSearch(value.trim());
      }}
    >
      <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
        className="pl-8"
        aria-label={th.common.search}
      />
    </form>
  );
}

export function ActiveFilter({
  value,
  onChange,
}: {
  value?: boolean;
  onChange: (v?: string) => void;
}) {
  return (
    <Select
      value={value === undefined ? 'all' : String(value)}
      onValueChange={(v) => onChange(v === 'all' ? undefined : v)}
    >
      <SelectTrigger className="sm:w-40" aria-label={th.common.status}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">ทุกสถานะ</SelectItem>
        <SelectItem value="true">{th.common.active}</SelectItem>
        <SelectItem value="false">{th.common.inactive}</SelectItem>
      </SelectContent>
    </Select>
  );
}

export function useListNavigation(
  pathname: string,
  current: Record<string, string | number | boolean | undefined>,
  push: (href: string) => void,
) {
  return (patch: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams();
    const merged: Record<string, unknown> = { ...current, ...patch };
    for (const [k, v] of Object.entries(merged)) {
      if (v !== undefined && v !== '' && v !== null) params.set(k, String(v));
    }
    push(`${pathname}?${params.toString()}`);
  };
}
