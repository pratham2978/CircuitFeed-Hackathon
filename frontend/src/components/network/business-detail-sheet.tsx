"use client";

import { Bot, Mail, MapPin } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { StatusBadge } from "@/components/shared/status-badge";
import { ListSkeleton } from "@/components/shared/states";
import { Mono } from "@/components/shared/copy";
import { useAuth } from "@/components/auth/auth-provider";
import { agentsApi } from "@/lib/api";
import { config } from "@/lib/config";
import { useApi } from "@/lib/hooks/use-api";
import { formatDate, humanize } from "@/lib/format";
import type { Business } from "@/lib/schemas";

export function BusinessDetailSheet({ business, onClose }: { business: Business | null; onClose: () => void }) {
  const { activeBusiness } = useAuth();
  const canReadAgents = Boolean(activeBusiness?.id) || config.allMocked;
  const agents = useApi(
    () => (business ? agentsApi.list({ business_id: business.id }) : Promise.resolve(null)),
    [business?.id],
    { enabled: Boolean(business) && canReadAgents },
  );
  return (
    <Sheet open={!!business} onOpenChange={(o) => !o && onClose()}>
      <SheetContent data-testid="business-detail-sheet">
        {business && (
          <div className="flex h-full flex-col overflow-y-auto p-6 scrollbar-thin">
            <SheetTitle className="text-lg font-semibold">{business.name}</SheetTitle>
            <SheetDescription className="mt-1 text-sm text-muted-foreground">{business.description}</SheetDescription>
            <div className="mt-4 flex flex-wrap gap-2">
              <StatusBadge status={business.verification_status} />
              <StatusBadge status="draft" label={humanize(business.category)} />
            </div>
            <dl className="mt-6 grid grid-cols-2 gap-4 text-sm">
              <div><dt className="text-xs text-slate-500">Location</dt><dd className="mt-1 flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-slate-500" />{business.location}</dd></div>
              <div><dt className="text-xs text-slate-500">Contact</dt><dd className="mt-1 flex min-w-0 items-center gap-1.5"><Mail className="h-3.5 w-3.5 shrink-0 text-slate-500" /><span className="min-w-0 break-all">{business.contact_email ?? "—"}</span></dd></div>
              <div><dt className="text-xs text-slate-500">Joined</dt><dd className="mt-1">{formatDate(business.created_at)}</dd></div>
              <div><dt className="text-xs text-slate-500">Business ID</dt><dd className="mt-1"><Mono>{business.id.slice(0, 18)}…</Mono></dd></div>
            </dl>
            <div className="mt-6">
              <p className="text-xs font-medium text-slate-300">Capabilities</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {business.capabilities.map((c) => <span key={c} className="rounded border border-border bg-background px-2 py-0.5 font-mono text-[11px] text-slate-300">{c}</span>)}
              </div>
            </div>
            <div className="mt-6">
              <p className="text-xs font-medium text-slate-300">Registered agents</p>
              <div className="mt-2 rounded-lg border border-border">
                {agents.loading ? <ListSkeleton rows={2} /> : !agents.data?.items.length ? (
                  <p className="p-4 text-xs text-slate-500">No discoverable agents registered.</p>
                ) : (
                  <ul className="divide-y divide-border">
                    {agents.data.items.map((a) => (
                      <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-3" data-testid={`business-agent-${a.id}`}>
                        <span className="flex items-center gap-2 text-sm"><Bot className="h-4 w-4 text-slate-500" />{a.name}</span>
                        <span className="flex gap-1.5"><StatusBadge status="draft" label={humanize(a.role)} /><StatusBadge status={a.status} /></span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
