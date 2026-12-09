"use client";

import { FileText } from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/states";
import { formatMoney, timeAgo } from "@/lib/format";
import type { Rfq } from "@/lib/schemas";
import { cn } from "@/lib/utils";

export function RfqList({ rfqs, selectedId, onSelect }: { rfqs: Rfq[]; selectedId: string | null; onSelect: (id: string) => void }) {
  if (!rfqs.length) return <EmptyState icon={FileText} title="No RFQs" description="Create an RFQ to start sourcing." testId="rfq-list-empty" />;
  return (
    <ul className="divide-y divide-border" data-testid="rfq-list">
      {rfqs.map((r) => (
        <li key={r.id}>
          <button
            type="button"
            onClick={() => onSelect(r.id)}
            data-testid={`rfq-list-item-${r.id}`}
            className={cn(
              "relative flex w-full flex-col gap-1.5 px-4 py-3 text-left transition-colors hover:bg-slate-800/30",
              selectedId === r.id && "bg-slate-800/40 before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-sky-400",
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-sm font-medium text-slate-100">{r.title}</span>
              <StatusBadge status={r.status} />
            </div>
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span>{r.quotation_count ?? 0} quotes · {timeAgo(r.created_at)}</span>
              <span className="tabular text-slate-300">{formatMoney(r.budget_limit, r.currency)}</span>
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}
