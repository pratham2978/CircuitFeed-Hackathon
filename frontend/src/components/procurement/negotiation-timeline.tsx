"use client";

import { Bot, User } from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import { ErrorState, ListSkeleton } from "@/components/shared/states";
import { quotationsApi } from "@/lib/api";
import { useApi } from "@/lib/hooks/use-api";
import { formatDateTime, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

export function NegotiationTimeline({ quotationId, version = 0, testId = "negotiation-timeline" }: { quotationId: string; version?: number; testId?: string }) {
  const rounds = useApi(() => quotationsApi.negotiations(quotationId), [quotationId, version]);
  if (rounds.loading && !rounds.data) return <ListSkeleton rows={2} />;
  if (rounds.error) return <ErrorState message={rounds.error} onRetry={rounds.refetch} />;
  const items = rounds.data?.items ?? [];
  if (!items.length) return <p className="py-3 text-xs text-slate-500" data-testid={`${testId}-empty`}>No negotiation rounds yet.</p>;
  return (
    <ol className="flex flex-col" data-testid={testId}>
      {items.map((r, i) => {
        const supplier = r.actor_type === "supplier_agent";
        return (
          <li key={r.id} className="relative flex gap-3 py-2" data-testid={`${testId}-round-${r.round_number}`}>
            {i < items.length - 1 && <span className="absolute left-[11px] top-8 h-[calc(100%-16px)] w-px bg-border" />}
            <span className={cn("relative z-10 mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border", supplier ? "border-indigo-400/30 bg-indigo-400/10" : "border-sky-400/30 bg-sky-400/10")}>
              {r.actor_type === "user" ? <User className="h-3 w-3 text-sky-300" /> : <Bot className={cn("h-3 w-3", supplier ? "text-indigo-300" : "text-sky-300")} />}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-medium text-slate-200">{r.actor_name ?? r.actor_type}</span>
                <StatusBadge status={r.action} />
                {r.proposed_price != null && <span className="tabular font-medium text-slate-100">{formatMoney(r.proposed_price)}</span>}
                {r.policy_decision && <StatusBadge status={r.policy_decision} label={`Policy: ${r.policy_decision}`} />}
              </div>
              {r.message && <p className="mt-1 text-xs text-slate-400">{r.message}</p>}
              <p className="mt-0.5 text-[11px] text-slate-600">Round {r.round_number} · {formatDateTime(r.created_at)}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
