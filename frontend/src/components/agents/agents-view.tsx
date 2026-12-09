"use client";

import { useMemo, useState } from "react";
import { Bot, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/shared/page-header";
import { FilterSelect, SearchInput, SegmentedControl } from "@/components/shared/filters";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { useAuth } from "@/components/auth/auth-provider";
import { AgentDetailSheet } from "./agent-detail-sheet";
import { RegisterAgentDialog } from "./register-agent-dialog";
import { agentsApi, businessesApi, errorMessage } from "@/lib/api";
import { config } from "@/lib/config";
import { useApi } from "@/lib/hooks/use-api";
import { useDebounced } from "@/lib/hooks/use-debounced";
import { humanize } from "@/lib/format";
import type { Agent, AgentCreate } from "@/lib/schemas";

type RoleFilter = "all" | "buyer" | "supplier" | "hybrid";

export function AgentsView() {
  const { activeBusiness } = useAuth();
  const me = activeBusiness?.id ?? "";
  const canRead = Boolean(me) || config.allMocked;
  const [q, setQ] = useState("");
  const [role, setRole] = useState<RoleFilter>("all");
  const [status, setStatus] = useState("");
  const [mine, setMine] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const dq = useDebounced(q);

  const agents = useApi(() => agentsApi.list({ q: dq, role: role === "all" ? undefined : role, status, business_id: mine ? me : undefined }), [dq, role, status, mine, me], { enabled: canRead });
  const businesses = useApi(() => businessesApi.list({ limit: 100 }), [me], { enabled: canRead });
  const bizName = useMemo(() => new Map(businesses.data?.items.map((b) => [b.id, b.name]) ?? []), [businesses.data]);
  const selected = agents.data?.items.find((a) => a.id === selectedId) ?? null;

  const register = async (input: AgentCreate) => {
    try {
      const a = await agentsApi.create(input);
      toast.success("Agent registered", { description: `${a.name} is now discoverable.` });
      setRegisterOpen(false);
      agents.refetch();
    } catch (e) {
      toast.error("Registration failed", { description: errorMessage(e) });
    }
  };

  const toggle = async (a: Agent) => {
    try {
      const next = a.status === "active" ? "inactive" : "active";
      await agentsApi.update(a.id, { status: next });
      toast.success(next === "active" ? "Agent activated" : "Agent deactivated", { description: a.name });
      agents.refetch();
    } catch (e) {
      toast.error("Update failed", { description: errorMessage(e) });
    }
  };

  return (
    <>
      <PageHeader
        title="Agent Registry"
        description="Versioned hosted UnoRouter workers and external OAuth 2.1 MCP agents with tenant-scoped capabilities."
        actions={<Button onClick={() => setRegisterOpen(true)} data-testid="register-agent-btn"><Plus /> Register agent</Button>}
      />

      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <SearchInput value={q} onChange={setQ} placeholder="Search agents…" testId="agent-search-input" className="lg:max-w-xs lg:flex-1" />
        <SegmentedControl value={role} onChange={setRole} testId="agent-role-filter" options={[{ value: "all", label: "All" }, { value: "buyer", label: "Buyer" }, { value: "supplier", label: "Supplier" }, { value: "hybrid", label: "Hybrid" }]} />
        <FilterSelect value={status} onChange={setStatus} allLabel="Any status" testId="agent-status-filter" options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]} />
        <label className="flex items-center gap-2 text-xs text-slate-300 lg:ml-2">
          <Checkbox checked={mine} onCheckedChange={(c) => setMine(!!c)} data-testid="agent-mine-filter" /> My business only
        </label>
      </div>

      <Card className="mt-4">
        {agents.loading && !agents.data ? <ListSkeleton /> : agents.error ? <ErrorState message={agents.error} onRetry={agents.refetch} /> : !agents.data?.items.length ? (
          <EmptyState icon={Bot} title="No agents found" description="Adjust filters or register a new agent." testId="agents-empty" />
        ) : (
          <Table data-testid="agents-table">
            <TableHeader>
              <TableRow>
                <TableHead>Agent</TableHead>
                <TableHead>Business</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Hosting</TableHead>
                <TableHead>Capabilities</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {agents.data.items.map((a) => (
                <TableRow key={a.id} className="cursor-pointer" onClick={() => setSelectedId(a.id)} data-testid={`agent-row-${a.id}`}>
                  <TableCell>
                    <p className="font-medium text-slate-100">{a.name}</p>
                    <p className="max-w-[260px] truncate text-xs text-slate-500">{a.description}</p>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-slate-300">{bizName.get(a.business_id) ?? "—"}{a.business_id === me && <span className="ml-1.5 text-sky-400">(you)</span>}</TableCell>
                  <TableCell className="text-xs capitalize text-slate-300">{a.role}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-slate-400">{a.hosting_mode === "hosted" ? "Hosted" : "External MCP"}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">{a.capabilities.slice(0, 3).map((c) => <span key={c} className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-slate-400">{c}</span>)}</div>
                  </TableCell>
                  <TableCell><StatusBadge status={a.status} testId={`agent-status-${a.id}`} /></TableCell>
                  <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                    {a.business_id === me ? (
                      <Button variant="ghost" size="sm" onClick={() => toggle(a)} data-testid={`agent-toggle-btn-${a.id}`}>{a.status === "active" ? "Deactivate" : "Activate"}</Button>
                    ) : (
                      <Button variant="ghost" size="sm" onClick={() => setSelectedId(a.id)} data-testid={`agent-view-btn-${a.id}`}>View</Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      <p className="mt-2 text-xs text-slate-500" data-testid="agents-count">{agents.data ? `${agents.data.total} agents · ${humanize(role)} roles` : ""}</p>

      <RegisterAgentDialog open={registerOpen} onOpenChange={setRegisterOpen} onSubmit={register} />
      <AgentDetailSheet agent={selected} businessName={selected ? bizName.get(selected.business_id) : undefined} isMine={selected?.business_id === me} onClose={() => setSelectedId(null)} onToggle={toggle} />
    </>
  );
}
