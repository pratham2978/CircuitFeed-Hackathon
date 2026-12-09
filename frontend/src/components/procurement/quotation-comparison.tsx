"use client";

import { motion } from "framer-motion";
import { Check, Clock, History, Package, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { Comparison, ComparisonRow } from "@/lib/schemas";
import { cn } from "@/lib/utils";

function Check2({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className={cn("flex items-center gap-1.5 text-xs", ok ? "text-emerald-300" : "text-red-300")}>
      {ok ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}{label}
    </span>
  );
}

function QuoteCard({ row, recommended, selected, budget, actions, index }: { row: ComparisonRow; recommended: boolean; selected: boolean; budget: number; actions: React.ReactNode; index: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: index * 0.05 }}
      className={cn("flex flex-col rounded-[20px] border bg-white p-5 shadow-card transition-colors", recommended ? "border-2 border-ink" : "border-border", selected && "ring-4 ring-lime/70")}
      data-testid={`quote-card-${row.quotation_id}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-slate-500">#{row.rank}</p>
          <p className="truncate text-sm font-semibold text-slate-100">{row.supplier_name}</p>
        </div>
        {recommended && <Badge tone="success" className="-rotate-3 border-[#C5E81F] bg-lime text-ink" data-testid={`quote-recommended-${row.quotation_id}`}><Sparkles className="h-3 w-3" /> Best fit</Badge>}
      </div>
      <p className="tabular mt-3 text-3xl font-bold text-ink" data-testid={`quote-price-${row.quotation_id}`}>{formatMoney(row.total_price)}</p>
      <p className={cn("tabular text-xs", row.within_budget ? "text-emerald-300" : "text-red-300")}>
        {row.within_budget ? `${formatMoney(row.budget_delta)} under budget` : `${formatMoney(Math.abs(row.budget_delta))} over ${formatMoney(budget)}`}
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-3 text-xs">
        <div><dt className="text-slate-500">Unit price</dt><dd className="tabular mt-0.5 text-slate-200">{formatMoney(row.unit_price)}</dd></div>
        <div><dt className="flex items-center gap-1 text-slate-500"><Package className="h-3 w-3" />Available</dt><dd className="tabular mt-0.5 text-slate-200">{row.available_quantity}</dd></div>
        <div className="col-span-2"><dt className="flex items-center gap-1 text-slate-500"><Clock className="h-3 w-3" />Delivery ETA</dt><dd className="mt-0.5 text-slate-200">{formatDateTime(row.delivery_eta)}</dd></div>
      </dl>
      <div className="mt-3 flex flex-col gap-1">
        <Check2 ok={row.within_budget} label="Within budget" />
        <Check2 ok={row.fulfils_quantity} label="Full quantity" />
        <Check2 ok={row.meets_deadline} label="Meets deadline" />
      </div>
      {row.score != null && (
        <div className="mt-3">
          <div className="flex justify-between text-[11px] text-slate-500"><span>Score</span><span className="tabular">{row.score}</span></div>
          <div className="h-1.5 rounded-full bg-[#EFECE3]"><div className="h-1.5 rounded-full border border-[#C5E81F] bg-lime" style={{ width: `${Math.min(100, row.score)}%` }} /></div>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-3">{actions}</div>
    </motion.div>
  );
}

export function QuotationComparison({ comparison, selectedQuoteId, onNegotiate, onHistory, onRequestApproval, approvalBusy, locked }: {
  locked: boolean;
  comparison: Comparison;
  selectedQuoteId: string | null;
  onNegotiate: (row: ComparisonRow) => void;
  onHistory: (row: ComparisonRow) => void;
  onRequestApproval: (row: ComparisonRow) => void;
  approvalBusy: string | null;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3" data-testid="quotation-comparison">
      {comparison.rows.map((row, i) => (
        <QuoteCard
          key={row.quotation_id}
          index={i}
          row={row}
          budget={comparison.budget_limit}
          recommended={row.quotation_id === comparison.recommended_quotation_id}
          selected={row.quotation_id === selectedQuoteId}
          actions={
            <>
              <Button size="sm" variant="secondary" disabled={locked} onClick={() => onNegotiate(row)} data-testid={`quote-negotiate-btn-${row.quotation_id}`}>Negotiate</Button>
              <Button size="sm" variant="ghost" onClick={() => onHistory(row)} data-testid={`quote-history-btn-${row.quotation_id}`}><History /> Rounds</Button>
              <Button size="sm" onClick={() => onRequestApproval(row)} disabled={locked || approvalBusy === row.quotation_id} data-testid={`quote-request-approval-btn-${row.quotation_id}`}>Request approval</Button>
            </>
          }
        />
      ))}
    </div>
  );
}
