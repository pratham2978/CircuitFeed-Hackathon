"use client";

import Link from "next/link";
import { Check, ShieldAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Mono } from "@/components/shared/copy";
import { NegotiationTimeline } from "@/components/procurement/negotiation-timeline";
import { formatDateTime, formatMoney, shortId } from "@/lib/format";
import type { Approval } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import type { Decision } from "./decision-dialog";

export function ApprovalDetail({ approval, onDecide }: { approval: Approval; onDecide: (d: Decision) => void }) {
  const failed = approval.policy_checks.filter((c) => !c.passed).length;
  return (
    <div className="flex flex-col gap-4" data-testid="approval-detail">
      <Card>
        <CardHeader className="flex-col gap-3 sm:flex-row">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-base" data-testid="approval-detail-title">{approval.rfq_title ?? "Purchase approval"}</CardTitle>
              <StatusBadge status={approval.status} testId="approval-detail-status" />
            </div>
            <CardDescription>{approval.supplier_business_name} · requested by {approval.requested_by ?? "agent"} · {formatDateTime(approval.requested_at)}</CardDescription>
          </div>
          {approval.status === "pending" && (
            <div className="flex gap-2 sm:ml-auto">
              <Button size="sm" variant="destructive" onClick={() => onDecide("reject")} data-testid="approval-reject-btn"><X /> Reject</Button>
              <Button size="sm" variant="success" onClick={() => onDecide("approve")} data-testid="approval-approve-btn"><Check /> Approve</Button>
            </div>
          )}
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div><p className="text-[11px] text-slate-500">Amount</p><p className="tabular text-xl font-semibold text-slate-50" data-testid="approval-detail-amount">{formatMoney(approval.amount, approval.currency)}</p></div>
          <div><p className="text-[11px] text-slate-500">Quotation</p><Mono>{shortId(approval.quotation_id)}</Mono></div>
          <div><p className="text-[11px] text-slate-500">Decided</p><p className="text-sm text-slate-200">{approval.decided_at ? `${approval.decided_by ?? ""} · ${formatDateTime(approval.decided_at)}` : "—"}</p></div>
          <div>
            <p className="text-[11px] text-slate-500">Purchase order</p>
            {approval.purchase_order_id ? <Link href="/procurement" className="font-mono text-[12px] text-sky-300 hover:underline" data-testid="approval-po-link">{shortId(approval.purchase_order_id)}</Link> : <p className="text-sm text-slate-500">—</p>}
          </div>
          {(approval.comment || approval.reason) && (
            <p className="col-span-2 rounded-md border border-border bg-background/40 p-3 text-xs text-slate-300 lg:col-span-4" data-testid="approval-decision-note">
              {approval.comment ? `Comment: ${approval.comment}` : `Reason: ${approval.reason}`}
            </p>
          )}
        </CardContent>
      </Card>

      <Card data-testid="policy-summary-card">
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2"><ShieldAlert className="h-4 w-4 text-amber-300" /> Policy guardrail summary</CardTitle>
            <CardDescription>{failed} of {approval.policy_checks.length} rules require human attention</CardDescription>
          </div>
        </CardHeader>
        <ul className="divide-y divide-border">
          {approval.policy_checks.map((c, i) => (
            <li key={i} className="flex items-start gap-3 px-5 py-3" data-testid={`policy-check-${i}`}>
              <span className={cn("mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full", c.passed ? "bg-emerald-500/10 text-emerald-300" : "bg-amber-500/10 text-amber-300")}>
                {c.passed ? <Check className="h-3 w-3" /> : <ShieldAlert className="h-3 w-3" />}
              </span>
              <div className="min-w-0">
                <p className="text-sm text-slate-200">{c.rule}</p>
                {c.detail && <p className="text-xs text-slate-500">{c.detail}</p>}
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Card data-testid="approval-negotiation-card">
        <CardHeader>
          <div>
            <CardTitle>Negotiation history</CardTitle>
            <CardDescription>Rounds that led to this agreed quotation</CardDescription>
          </div>
        </CardHeader>
        <CardContent><NegotiationTimeline quotationId={approval.quotation_id} testId="approval-negotiation-timeline" /></CardContent>
      </Card>
    </div>
  );
}
