"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { SegmentedControl } from "@/components/shared/filters";
import { EmptyState, ErrorState, ListSkeleton, SimulatedNotice } from "@/components/shared/states";
import { isMocked } from "@/lib/config";
import { StatusBadge } from "@/components/shared/status-badge";
import { ApprovalDetail } from "./approval-detail";
import { DecisionDialog, type Decision } from "./decision-dialog";
import { PolicyDialog } from "./policy-dialog";
import { approvalsApi, policiesApi } from "@/lib/api";
import { useApi } from "@/lib/hooks/use-api";
import { formatMoney, timeAgo } from "@/lib/format";
import type { ApprovalStatus } from "@/lib/schemas";
import { cn } from "@/lib/utils";

function PolicyStrip() {
  const policy = useApi(() => policiesApi.get(), []);
  const [open, setOpen] = useState(false);
  if (!policy.data) return null;
  const p = policy.data;
  const items = [
    ["Auto RFQ budget", formatMoney(p.max_auto_rfq_budget)],
    ["Auto-negotiation", formatMoney(p.max_auto_negotiation_budget)],
    ["Max rounds", String(p.max_negotiation_rounds)],
    ["Human PO approval", p.require_human_po_approval ? "Required" : "Off"],
  ];
  return (
    <Card className="mb-4 flex flex-col gap-3 p-4 sm:flex-row sm:items-center" data-testid="policy-strip">
      <div className="grid flex-1 grid-cols-2 gap-3 md:grid-cols-4">
        {items.map(([k, v]) => (
          <div key={k}><p className="text-[11px] text-slate-500">{k}</p><p className="tabular text-sm font-medium text-slate-100">{v}</p></div>
        ))}
      </div>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)} data-testid="edit-policy-btn"><Settings2 /> Edit policy</Button>
      <PolicyDialog policy={p} open={open} onOpenChange={setOpen} onSaved={(saved) => { setOpen(false); policy.setData(saved); }} />
    </Card>
  );
}

export function ApprovalsView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const selectedId = params.get("id");
  const [status, setStatus] = useState<ApprovalStatus>("pending");
  const [decision, setDecision] = useState<Decision | null>(null);
  const list = useApi(() => approvalsApi.list(status), [status], { pollIntervalMs: isMocked("/approvals") ? undefined : 8000 });
  const selected = list.data?.items.find((a) => a.id === selectedId) ?? null;
  const select = (id: string) => router.replace(`${pathname}?id=${id}`, { scroll: false });

  useEffect(() => {
    if (list.data && !selected && list.data.items.length) select(list.data.items[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.data, selected]);

  return (
    <>
      <PageHeader title="Approvals" description="Human-in-the-loop review for purchases that policy will not let agents finalise on their own." />
      {(isMocked("/approvals") || isMocked("/policies")) && <SimulatedNotice area="Approvals and policy guardrails" />}
      <PolicyStrip />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
        <Card className="h-fit overflow-hidden">
          <div className="border-b border-border p-3">
            <SegmentedControl value={status} onChange={(s) => { setStatus(s); router.replace(pathname, { scroll: false }); }} testId="approval-status-filter" options={[{ value: "pending", label: "Pending" }, { value: "approved", label: "Approved" }, { value: "rejected", label: "Rejected" }]} />
          </div>
          {list.loading && !list.data ? <ListSkeleton /> : list.error ? <ErrorState message={list.error} onRetry={list.refetch} /> : !list.data?.items.length ? (
            <EmptyState icon={CheckCircle2} title={`No ${status} approvals`} testId="approvals-empty" />
          ) : (
            <ul className="divide-y divide-border" data-testid="approval-queue">
              {list.data.items.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => select(a.id)}
                    data-testid={`approval-item-${a.id}`}
                    className={cn("relative flex w-full flex-col gap-1 px-4 py-3 text-left transition-colors hover:bg-slate-800/30", selectedId === a.id && "bg-slate-800/40 before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-amber-400")}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-slate-100">{a.rfq_title}</span>
                      <span className="tabular text-sm text-slate-100">{formatMoney(a.amount)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="truncate">{a.supplier_business_name} · {timeAgo(a.requested_at)}</span>
                      <StatusBadge status={a.status} />
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {selected ? <ApprovalDetail key={selected.id} approval={selected} onDecide={setDecision} /> : (
          <Card><EmptyState title="Nothing selected" description="Choose an approval request to review policy and negotiation history." /></Card>
        )}
      </div>
      <DecisionDialog approval={selected} decision={decision} onClose={() => setDecision(null)} onDone={() => { setDecision(null); list.refetch(); }} />
    </>
  );
}
