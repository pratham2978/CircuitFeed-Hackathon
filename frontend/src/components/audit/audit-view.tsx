"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Download, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/shared/page-header";
import { FilterSelect, SearchInput } from "@/components/shared/filters";
import { EmptyState, ErrorState, ListSkeleton, SimulatedNotice } from "@/components/shared/states";
import { isMocked } from "@/lib/config";
import { StatusBadge } from "@/components/shared/status-badge";
import { Mono } from "@/components/shared/copy";
import { PayloadDialog } from "./payload-dialog";
import { exportAuditLogs } from "./export";
import { auditApi } from "@/lib/api";
import { useApi } from "@/lib/hooks/use-api";
import { useDebounced } from "@/lib/hooks/use-debounced";
import { formatDateTime, humanize, shortId } from "@/lib/format";
import { ACTOR_TYPES, RESOURCE_TYPES, type AuditLog } from "@/lib/schemas";

const PAGE = 15;
const opts = (xs: readonly string[]) => xs.map((x) => ({ value: x, label: humanize(x) }));

export function AuditView() {
  const [action, setAction] = useState("");
  const [resource, setResource] = useState("");
  const [actor, setActor] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<AuditLog | null>(null);
  const da = useDebounced(action);

  const query = {
    action: da, resource_type: resource, actor_type: actor,
    from: from ? new Date(from).toISOString() : undefined, to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined,
  };
  const logs = useApi(
    () => auditApi.list({ ...query, limit: PAGE, offset }),
    [da, resource, actor, from, to, offset],
    { pollIntervalMs: isMocked("/audit-logs") ? undefined : 10000 },
  );
  const resetPage = <T,>(fn: (v: T) => void) => (v: T) => { fn(v); setOffset(0); };
  const total = logs.data?.total ?? 0;

  const exportAll = async (format: "csv" | "json") => {
    const items: AuditLog[] = [];
    let nextOffset = 0;
    while (items.length < 1000) {
      const page = await auditApi.list({ ...query, limit: 100, offset: nextOffset });
      items.push(...page.items);
      if (items.length >= page.total || page.items.length < 100) break;
      nextOffset += 100;
    }
    exportAuditLogs(items, format);
  };

  return (
    <>
      <PageHeader
        title="Audit"
        description="Append-only history of every registration, key change, RFQ, quotation, negotiation, policy decision, approval and purchase order."
        actions={
          <>
            <Button variant="secondary" onClick={() => exportAll("csv")} data-testid="audit-export-csv-btn"><Download /> CSV</Button>
            <Button variant="secondary" onClick={() => exportAll("json")} data-testid="audit-export-json-btn"><Download /> JSON</Button>
          </>
        }
      />
      {isMocked("/audit-logs") && <SimulatedNotice area="Audit history" />}

      <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center">
        <SearchInput value={action} onChange={resetPage(setAction)} placeholder="Filter by action, e.g. rfq.sent" testId="audit-action-filter" className="lg:w-64" />
        <FilterSelect value={resource} onChange={resetPage(setResource)} options={opts(RESOURCE_TYPES)} allLabel="All resources" testId="audit-resource-filter" />
        <FilterSelect value={actor} onChange={resetPage(setActor)} options={opts(ACTOR_TYPES)} allLabel="All actors" testId="audit-actor-filter" />
        <div className="flex items-center gap-2">
          <Input type="date" value={from} onChange={(e) => resetPage(setFrom)(e.target.value)} className="w-full lg:w-40" aria-label="From date" data-testid="audit-from-filter" />
          <span className="text-xs text-slate-500">to</span>
          <Input type="date" value={to} onChange={(e) => resetPage(setTo)(e.target.value)} className="w-full lg:w-40" aria-label="To date" data-testid="audit-to-filter" />
        </div>
      </div>

      <Card className="mt-4">
        {logs.loading && !logs.data ? <ListSkeleton rows={8} /> : logs.error ? <ErrorState message={logs.error} onRetry={logs.refetch} /> : !logs.data?.items.length ? (
          <EmptyState icon={ScrollText} title="No audit events match" description="Clear filters to see the full trail." testId="audit-empty" />
        ) : (
          <Table data-testid="audit-table">
            <TableHeader>
              <TableRow>
                <TableHead>Timestamp</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Resource</TableHead>
                <TableHead>Outcome</TableHead>
                <TableHead className="text-right">Payload</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {logs.data.items.map((l) => (
                <TableRow key={l.id} data-testid={`audit-row-${l.id}`}>
                  <TableCell className="tabular whitespace-nowrap text-xs text-slate-400">{formatDateTime(l.created_at)}</TableCell>
                  <TableCell>
                    <p className="whitespace-nowrap text-sm text-slate-200">{l.actor_name ?? "—"}</p>
                    <p className="text-[11px] text-slate-500">{humanize(l.actor_type)}</p>
                  </TableCell>
                  <TableCell className="font-mono text-[12px] text-slate-100">{l.action}</TableCell>
                  <TableCell>
                    <p className="text-xs text-slate-300">{humanize(l.resource_type)}</p>
                    {l.resource_id && <Mono className="text-[11px]">{shortId(l.resource_id)}</Mono>}
                  </TableCell>
                  <TableCell>{l.outcome ? <StatusBadge status={l.outcome} /> : "—"}</TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="sm" onClick={() => setSelected(l)} data-testid={`audit-view-payload-${l.id}`}>View</Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-slate-500">
          <span data-testid="audit-pagination-label">{total ? `${offset + 1}–${Math.min(offset + PAGE, total)} of ${total}` : "0 events"}</span>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - PAGE))} data-testid="audit-prev-page-btn"><ChevronLeft /> Prev</Button>
            <Button variant="secondary" size="sm" disabled={offset + PAGE >= total} onClick={() => setOffset((o) => o + PAGE)} data-testid="audit-next-page-btn">Next <ChevronRight /></Button>
          </div>
        </div>
      </Card>
      <PayloadDialog log={selected} onClose={() => setSelected(null)} />
    </>
  );
}
