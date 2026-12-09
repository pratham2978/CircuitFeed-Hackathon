"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bot, CheckCircle2, FileText, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { KpiCard } from "@/components/shared/kpi-card";
import { FadeIn } from "@/components/shared/page-header";
import { DashboardHero } from "./hero";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { AuditFeed } from "@/components/audit/audit-feed";
import { RfqForm } from "@/components/procurement/rfq-form";
import { useAuth } from "@/components/auth/auth-provider";
import { agentsApi, approvalsApi, auditApi, purchaseOrdersApi, rfqsApi } from "@/lib/api";
import { isMocked } from "@/lib/config";
import { useApi } from "@/lib/hooks/use-api";
import { formatMoney, timeAgo } from "@/lib/format";

const INACTIVE_RFQ = ["draft", "awarded", "closed", "cancelled"];

export function DashboardView() {
  const router = useRouter();
  const { activeBusiness } = useAuth();
  const me = activeBusiness?.id ?? "";
  const canReadAgents = Boolean(me) || isMocked("/agents");
  const rfqs = useApi(() => rfqsApi.list("outbound"), [me], { pollIntervalMs: isMocked("/rfqs") ? undefined : 10000 });
  const approvals = useApi(() => approvalsApi.list("pending"), [me], { pollIntervalMs: isMocked("/approvals") ? undefined : 10000 });
  const agents = useApi(() => agentsApi.list({ status: "active" }), [me], { enabled: canReadAgents, pollIntervalMs: isMocked("/agents") ? undefined : 15000 });
  const pos = useApi(() => purchaseOrdersApi.list(), [me], { pollIntervalMs: isMocked("/purchase-orders") ? undefined : 10000 });
  const audit = useApi(() => auditApi.list({ limit: 7 }), [me], { pollIntervalMs: isMocked("/audit-logs") ? undefined : 10000 });

  const activeRfqs = rfqs.data?.items.filter((r) => !INACTIVE_RFQ.includes(r.status)) ?? [];
  const businessLabel = activeBusiness ? `${activeBusiness.name} · ${activeBusiness.location}` : undefined;

  return (
    <>
      <DashboardHero pending={approvals.data?.total ?? 0} businessLabel={businessLabel} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard index={0} testId="kpi-active-rfqs" label="Active RFQs" icon={FileText} loading={rfqs.loading} value={activeRfqs.length} hint={`${rfqs.data?.total ?? 0} total outbound`} />
        <KpiCard index={1} testId="kpi-pending-approvals" label="Pending approvals" icon={CheckCircle2} loading={approvals.loading} value={approvals.data?.total ?? 0} hint="Human sign-off required" />
        <KpiCard index={2} testId="kpi-active-agents" label="Active agents" icon={Bot} loading={agents.loading} value={agents.data?.total ?? 0} hint="Discoverable on network" />
        <KpiCard index={3} testId="kpi-completed-pos" label="Purchase orders" icon={ShoppingCart} loading={pos.loading} value={pos.data?.total ?? 0} hint={pos.data ? formatMoney(pos.data.items.reduce((s, p) => s + p.total_amount, 0)) + " issued" : undefined} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-6">
          <FadeIn delay={0.1}>
            <Card data-testid="quick-rfq-card">
              <CardHeader>
                <div>
                  <CardTitle>Quick procurement launch</CardTitle>
                  <CardDescription>Create a draft RFQ, then dispatch it to suppliers from Procurement.</CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                <RfqForm compact idPrefix="quick-rfq" onCreated={(rfq) => router.push(`/procurement?rfq=${rfq.id}`)} />
              </CardContent>
            </Card>
          </FadeIn>

          <FadeIn delay={0.15}>
            <Card data-testid="active-rfqs-card">
              <CardHeader>
                <div>
                  <CardTitle>Active RFQs</CardTitle>
                  <CardDescription>Outbound requests in flight</CardDescription>
                </div>
                <Button asChild variant="ghost" size="sm"><Link href="/procurement" data-testid="active-rfqs-view-all">View all</Link></Button>
              </CardHeader>
              {rfqs.loading ? <ListSkeleton rows={3} /> : rfqs.error ? <ErrorState message={rfqs.error} onRetry={rfqs.refetch} /> : activeRfqs.length === 0 ? (
                <EmptyState title="No active RFQs" description="Launch one above to start sourcing." />
              ) : (
                <ul className="divide-y divide-border">
                  {activeRfqs.map((r) => (
                    <li key={r.id}>
                      <Link href={`/procurement?rfq=${r.id}`} className="flex items-center gap-4 px-5 py-3 transition-colors hover:bg-slate-800/30" data-testid={`active-rfq-${r.id}`}>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-slate-100">{r.title}</p>
                          <p className="text-xs text-slate-500">{r.quotation_count ?? 0} quotations · due {timeAgo(r.delivery_by)}</p>
                        </div>
                        <span className="tabular hidden text-sm text-slate-300 sm:block">{formatMoney(r.budget_limit)}</span>
                        <StatusBadge status={r.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </FadeIn>
        </div>

        <div className="flex flex-col gap-6">
          <FadeIn delay={0.12}>
            <Card data-testid="pending-approvals-card">
              <CardHeader>
                <div>
                  <CardTitle>Needs your approval</CardTitle>
                  <CardDescription>Policy requires human sign-off</CardDescription>
                </div>
              </CardHeader>
              {approvals.loading ? <ListSkeleton rows={2} /> : approvals.error ? <ErrorState message={approvals.error} onRetry={approvals.refetch} /> : !approvals.data?.items.length ? (
                <EmptyState title="All clear" description="No purchases waiting for approval." icon={CheckCircle2} />
              ) : (
                <ul className="divide-y divide-border">
                  {approvals.data.items.slice(0, 3).map((a) => (
                    <li key={a.id}>
                      <Link href={`/approvals?id=${a.id}`} className="flex items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-slate-800/30" data-testid={`dashboard-approval-${a.id}`}>
                        <div className="min-w-0">
                          <p className="truncate text-sm text-slate-100">{a.rfq_title}</p>
                          <p className="truncate text-xs text-slate-500">{a.supplier_business_name}</p>
                        </div>
                        <span className="tabular rounded-full border border-[#FCD34D] bg-[#FDE68A] px-2.5 py-0.5 text-sm font-semibold text-[#78350F] shadow-candy">{formatMoney(a.amount)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </FadeIn>

          <FadeIn delay={0.18}>
            <Card data-testid="recent-audit-card">
              <CardHeader>
                <div>
                  <CardTitle>Recent activity</CardTitle>
                  <CardDescription>Latest audit events</CardDescription>
                </div>
                <Button asChild variant="ghost" size="sm"><Link href="/audit" data-testid="recent-audit-view-all">Audit log</Link></Button>
              </CardHeader>
              <CardContent className="py-2">
                {audit.loading ? <ListSkeleton rows={4} /> : audit.error ? <ErrorState message={audit.error} onRetry={audit.refetch} /> : <AuditFeed logs={audit.data?.items ?? []} testId="dashboard-audit-feed" />}
              </CardContent>
            </Card>
          </FadeIn>
        </div>
      </div>
    </>
  );
}
