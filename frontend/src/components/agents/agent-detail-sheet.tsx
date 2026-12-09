"use client";

import { useState } from "react";
import { Loader2, Play, Settings2, ShieldCheck, Square } from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/shared/status-badge";
import { CopyButton, Mono } from "@/components/shared/copy";
import { Field } from "@/components/shared/states";
import { UNOROUTER_FREE_PRESETS, UnoRouterRoutingPill } from "@/components/shared/unorouter-badge";
import { agentsApi, errorMessage, unorouterApi } from "@/lib/api";
import { isMocked } from "@/lib/config";
import { useApi } from "@/lib/hooks/use-api";
import { formatDate, formatDateTime, humanize } from "@/lib/format";
import type { Agent, AgentRun, UnoRouterRouting } from "@/lib/schemas";

export function AgentDetailSheet({
  agent,
  businessName,
  isMine,
  onClose,
  onToggle,
}: {
  agent: Agent | null;
  businessName?: string;
  isMine: boolean;
  onClose: () => void;
  onToggle: (a: Agent) => void;
}) {
  const canManageHosted = Boolean(agent && isMine && agent.hosting_mode === "hosted" && !isMocked("/agents"));
  const configs = useApi(
    () => (agent && canManageHosted ? agentsApi.configurations(agent.id) : Promise.resolve(null)),
    [agent?.id, canManageHosted],
    { enabled: Boolean(agent && canManageHosted) },
  );

  const [provider, setProvider] = useState<"unorouter" | "gemini" | "groq">("unorouter");
  const [model, setModel] = useState("gemma-4-12b:free");
  const [instructions, setInstructions] = useState("Evaluate procurement items conservatively within active business policy.");
  const [prompt, setPrompt] = useState("");
  const [runId, setRunId] = useState<string | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [startingRun, setStartingRun] = useState(false);
  const [editingConfig, setEditingConfig] = useState(false);

  const unoModels = useApi(
    () => (canManageHosted ? unorouterApi.models() : Promise.resolve(null)),
    [canManageHosted],
    { enabled: Boolean(agent && canManageHosted) },
  );

  const activeRun = useApi<AgentRun | null>(
    () => (runId ? agentsApi.getRun(runId) : Promise.resolve(null)),
    [runId],
    { enabled: Boolean(runId && canManageHosted), pollIntervalMs: runId ? 2500 : undefined },
  );

  const latestConfig = configs.data?.items[0] ?? null;
  const showConfigForm = !latestConfig || editingConfig;
  const runStatus = activeRun.data?.status;
  const runDone = runStatus === "completed" || runStatus === "failed" || runStatus === "cancelled";
  const runRouting = (activeRun.data?.result as { routing?: Partial<UnoRouterRouting> } | null | undefined)?.routing;

  const saveConfiguration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agent) return;
    setSavingConfig(true);
    try {
      await agentsApi.configure(agent.id, {
        provider,
        model: model.trim(),
        instructions: instructions.trim(),
        max_cost_usd: 0.25,
        timeout_seconds: 30,
        max_attempts: 3,
      });
      toast.success("Agent configuration saved");
      setEditingConfig(false);
      void configs.refetch();
    } catch (err) {
      toast.error("Configuration failed", { description: errorMessage(err) });
    } finally {
      setSavingConfig(false);
    }
  };

  const triggerRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agent || !prompt.trim()) return;
    setStartingRun(true);
    try {
      const created = await agentsApi.run(agent.id, { prompt: prompt.trim() });
      setRunId(created.id);
      setPrompt("");
      toast.success("Agent run queued");
    } catch (err) {
      toast.error("Could not start run", { description: errorMessage(err) });
    } finally {
      setStartingRun(false);
    }
  };

  const cancelActiveRun = async () => {
    if (!runId) return;
    try {
      await agentsApi.cancelRun(runId);
      void activeRun.refetch();
      toast.success("Cancellation requested");
    } catch (err) {
      toast.error("Cancel failed", { description: errorMessage(err) });
    }
  };

  return (
    <Sheet open={!!agent} onOpenChange={(o) => { if (!o) { setRunId(null); onClose(); } }}>
      <SheetContent data-testid="agent-detail-sheet">
        {agent && (
          <div className="flex h-full flex-col overflow-y-auto p-6 scrollbar-thin">
            <SheetTitle className="text-lg font-semibold">{agent.name}</SheetTitle>
            <SheetDescription className="mt-1 text-sm text-muted-foreground">{agent.description || "No description"}</SheetDescription>
            <div className="mt-4 flex flex-wrap gap-2">
              <StatusBadge status={agent.status} />
              <StatusBadge status="sent" label={humanize(agent.role)} />
              <StatusBadge status="draft" label={agent.hosting_mode === "hosted" ? "Hosted" : "External MCP"} />
            </div>
            <dl className="mt-6 grid grid-cols-2 gap-4 text-sm">
              <div><dt className="text-xs text-slate-500">Business</dt><dd className="mt-1">{businessName ?? "—"}</dd></div>
              <div><dt className="text-xs text-slate-500">Registered</dt><dd className="mt-1">{formatDate(agent.created_at)}</dd></div>
              <div className="col-span-2"><dt className="text-xs text-slate-500">Agent ID</dt><dd className="mt-1 flex items-center gap-2"><Mono>{agent.id}</Mono><CopyButton value={agent.id} testId="copy-agent-id-btn" /></dd></div>
              {agent.endpoint_url && <div className="col-span-2"><dt className="text-xs text-slate-500">Endpoint</dt><dd className="mt-1"><Mono className="text-sky-200">{agent.endpoint_url}</Mono></dd></div>}
            </dl>
            {[{ label: "Categories", items: agent.categories }, { label: "Capabilities", items: agent.capabilities }].map((g) => (
              <div key={g.label} className="mt-6">
                <p className="text-xs font-medium text-slate-300">{g.label}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {g.items.length ? g.items.map((c) => <span key={c} className="rounded border border-border bg-background px-2 py-0.5 font-mono text-[11px] text-slate-300">{c}</span>) : <span className="text-xs text-slate-500">None</span>}
                </div>
              </div>
            ))}

            {canManageHosted && (
              <div className="mt-6 flex flex-col gap-4 border-t border-border pt-5" data-testid="hosted-agent-runtime">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                    <Settings2 className="h-3.5 w-3.5" /> Hosted runtime
                  </p>
                  <div className="flex items-center gap-2">
                    {latestConfig && (
                      <span className="text-[11px] text-slate-500" data-testid="agent-config-version">
                        v{latestConfig.version} · {latestConfig.provider}/{latestConfig.model}
                      </span>
                    )}
                    {latestConfig && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-[11px]"
                        onClick={() => setEditingConfig((v) => !v)}
                        data-testid="agent-edit-config-btn"
                      >
                        {editingConfig ? "Cancel" : "Switch model"}
                      </Button>
                    )}
                  </div>
                </div>

                {showConfigForm && (
                  <form onSubmit={saveConfiguration} className="flex flex-col gap-2.5 rounded-2xl border border-border bg-paper p-3" data-testid="agent-config-form">
                    <div className="flex items-center justify-between">
                      <p className="text-xs text-slate-500">Configure a provider before running tasks:</p>
                      {provider === "unorouter" && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300">
                          <ShieldCheck className="h-3 w-3" /> :free zero-bill guard
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Select value={provider} onValueChange={(val) => {
                        const p = val as "unorouter" | "gemini" | "groq";
                        setProvider(p);
                        setModel(
                          p === "unorouter"
                            ? "gemma-4-12b:free"
                            : p === "gemini"
                              ? "gemini-2.5-flash"
                              : "llama-3.3-70b-versatile",
                        );
                      }}>
                        <SelectTrigger data-testid="agent-provider-select"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="unorouter">UnoRouter (:free)</SelectItem>
                          <SelectItem value="gemini">Gemini</SelectItem>
                          <SelectItem value="groq">Groq</SelectItem>
                        </SelectContent>
                      </Select>
                      {provider === "unorouter" ? (
                        <Select value={model} onValueChange={setModel}>
                          <SelectTrigger data-testid="agent-model-input"><SelectValue placeholder="Choose :free model" /></SelectTrigger>
                          <SelectContent>
                            {(unoModels.data?.items?.length
                              ? unoModels.data.items.slice(0, 30).map((m) => ({ id: m.id, label: `${m.id} (${m.family})` }))
                              : UNOROUTER_FREE_PRESETS.map((p) => ({ id: p.id, label: p.label }))
                            ).map((opt) => (
                              <SelectItem key={opt.id} value={opt.id}>{opt.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Input value={model} onChange={(e) => setModel(e.target.value)} placeholder="Model ID" data-testid="agent-model-input" />
                      )}
                    </div>
                    <Textarea rows={2} value={instructions} onChange={(e) => setInstructions(e.target.value)} data-testid="agent-instructions-input" />
                    <Button type="submit" size="sm" variant="secondary" disabled={savingConfig} data-testid="agent-save-config-btn">
                      {savingConfig && <Loader2 className="animate-spin" />} Save configuration
                    </Button>
                  </form>
                )}

                {latestConfig && (
                  <form onSubmit={triggerRun} className="flex flex-col gap-2.5 rounded-2xl border border-border bg-paper p-3" data-testid="agent-run-form">
                    <Field label="Execute durable run" htmlFor="agent-run-prompt">
                      <Textarea
                        id="agent-run-prompt"
                        rows={2}
                        value={prompt}
                        onChange={(e) => setPrompt(e.target.value)}
                        placeholder="e.g. Source 50 kg red onions in Bengaluru under ₹2,000"
                        data-testid="agent-run-prompt-input"
                      />
                    </Field>
                    <Button type="submit" size="sm" disabled={startingRun || !prompt.trim()} data-testid="agent-start-run-btn">
                      {startingRun ? <Loader2 className="animate-spin" /> : <Play />} Queue agent run
                    </Button>
                  </form>
                )}

                {activeRun.data && (
                  <div className="rounded-2xl border border-border bg-white p-3 text-xs" data-testid="agent-run-status-card">
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge status={activeRun.data.status} testId="agent-run-status-badge" />
                      <span className="text-[11px] text-slate-500">{formatDateTime(activeRun.data.created_at)}</span>
                    </div>
                    <UnoRouterRoutingPill routing={runRouting} />
                    {activeRun.data.error_code && (
                      <p className="mt-2 text-red-600">Error: {activeRun.data.error_code}</p>
                    )}
                    {!runDone && (
                      <Button variant="ghost" size="sm" onClick={cancelActiveRun} className="mt-2 h-7 px-2 text-xs" data-testid="agent-cancel-run-btn">
                        <Square className="h-3 w-3" /> Cancel run
                      </Button>
                    )}
                  </div>
                )}
              </div>
            )}

            {isMine && (
              <div className="mt-auto border-t border-border pt-4">
                <Button variant={agent.status === "active" ? "destructive" : "success"} onClick={() => onToggle(agent)} data-testid="agent-detail-toggle-btn">
                  {agent.status === "active" ? "Deactivate agent" : "Activate agent"}
                </Button>
              </div>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
