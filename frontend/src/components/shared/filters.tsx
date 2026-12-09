"use client";

import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export function SearchInput({ value, onChange, placeholder, testId, className }: { value: string; onChange: (v: string) => void; placeholder?: string; testId?: string; className?: string }) {
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="pl-9" data-testid={testId} />
    </div>
  );
}

export type Option = { value: string; label: string };

export function FilterSelect({ value, onChange, options, allLabel, testId, className }: { value: string; onChange: (v: string) => void; options: Option[]; allLabel: string; testId?: string; className?: string }) {
  return (
    <Select value={value || "__all"} onValueChange={(v) => onChange(v === "__all" ? "" : v)}>
      <SelectTrigger className={cn("w-full sm:w-44", className)} data-testid={testId}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__all">{allLabel}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} data-testid={testId ? `${testId}-option-${o.value}` : undefined}>{o.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function SegmentedControl<T extends string>({ value, onChange, options, testId }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; count?: number }[]; testId?: string }) {
  return (
    <div className="inline-flex h-10 items-center gap-1 rounded-full border border-border bg-[#EFECE3] p-1" data-testid={testId}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          data-testid={testId ? `${testId}-${o.value}` : undefined}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors",
            value === o.value ? "bg-ink text-white shadow-tactile" : "text-zinc-600 hover:text-ink",
          )}
        >
          {o.label}
          {o.count != null && <span className="tabular text-[10px] opacity-60">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}
