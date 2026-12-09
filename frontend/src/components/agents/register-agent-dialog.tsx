"use client";

import { useState } from "react";
import { Cloud, Loader2, Plug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field } from "@/components/shared/states";
import { splitList, validate, type FieldErrors } from "@/lib/forms";
import { AgentCreateSchema, type AgentCreate } from "@/lib/schemas";
import { cn } from "@/lib/utils";

const MODES = [
  { value: "hosted", label: "Hosted by Kavach", icon: Cloud, hint: "Runs on Kavach agent runtime" },
  { value: "external_mcp", label: "External MCP agent", icon: Plug, hint: "Your agent, connected over MCP" },
] as const;

export function RegisterAgentDialog({ open, onOpenChange, onSubmit }: { open: boolean; onOpenChange: (o: boolean) => void; onSubmit: (input: AgentCreate) => Promise<void> }) {
  const [v, setV] = useState({ name: "", role: "buyer", hosting_mode: "hosted", description: "", categories: "produce", capabilities: "discover, rfq, negotiate", endpoint_url: "" });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);
  const set = (k: keyof typeof v) => (val: string) => setV((p) => ({ ...p, [k]: val }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = validate(AgentCreateSchema, {
      ...v, categories: splitList(v.categories), capabilities: splitList(v.capabilities),
      endpoint_url: v.hosting_mode === "external_mcp" ? v.endpoint_url || null : null,
    });
    if (!result.success) return setErrors(result.errors);
    setErrors({});
    setPending(true);
    try {
      await onSubmit(result.data);
      setV((p) => ({ ...p, name: "", description: "", endpoint_url: "" }));
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl" data-testid="register-agent-dialog">
        <DialogHeader>
          <DialogTitle>Register an agent</DialogTitle>
          <DialogDescription>Make an agent discoverable as a representative of your business (POST /agents).</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Hosting mode">
            {MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                role="radio"
                aria-checked={v.hosting_mode === m.value}
                onClick={() => set("hosting_mode")(m.value)}
                data-testid={`hosting-mode-${m.value}`}
                className={cn("flex flex-col items-start gap-1 rounded-md border p-3 text-left transition-colors", v.hosting_mode === m.value ? "border-sky-500/50 bg-sky-500/5" : "border-border hover:border-outline")}
              >
                <m.icon className={cn("h-4 w-4", v.hosting_mode === m.value ? "text-sky-400" : "text-slate-500")} />
                <span className="text-sm font-medium text-slate-100">{m.label}</span>
                <span className="text-[11px] text-slate-500">{m.hint}</span>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_150px]">
            <Field label="Agent name" htmlFor="agent-name" error={errors.name}>
              <Input id="agent-name" value={v.name} onChange={(e) => set("name")(e.target.value)} placeholder="e.g. Buyer Scout" data-testid="agent-name-input" />
            </Field>
            <Field label="Role" htmlFor="agent-role">
              <Select value={v.role} onValueChange={set("role")}>
                <SelectTrigger id="agent-role" data-testid="agent-role-select"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["buyer", "supplier", "hybrid"].map((r) => <SelectItem key={r} value={r} data-testid={`agent-role-${r}`} className="capitalize">{r}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          </div>
          {v.hosting_mode === "external_mcp" && (
            <Field label="Endpoint URL" htmlFor="agent-endpoint" error={errors.endpoint_url}>
              <Input id="agent-endpoint" value={v.endpoint_url} onChange={(e) => set("endpoint_url")(e.target.value)} placeholder="https://agents.example.com/mcp" className="font-mono text-[13px]" data-testid="agent-endpoint-input" />
            </Field>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Categories" htmlFor="agent-categories" error={errors.categories} hint="Comma separated">
              <Input id="agent-categories" value={v.categories} onChange={(e) => set("categories")(e.target.value)} data-testid="agent-categories-input" />
            </Field>
            <Field label="Capabilities" htmlFor="agent-capabilities" hint="Comma separated">
              <Input id="agent-capabilities" value={v.capabilities} onChange={(e) => set("capabilities")(e.target.value)} data-testid="agent-capabilities-input" />
            </Field>
          </div>
          <Field label="Description" htmlFor="agent-description">
            <Textarea id="agent-description" rows={2} value={v.description} onChange={(e) => set("description")(e.target.value)} data-testid="agent-description-input" />
          </Field>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} data-testid="register-agent-cancel-btn">Cancel</Button>
            <Button type="submit" disabled={pending} data-testid="register-agent-submit-btn">{pending && <Loader2 className="animate-spin" />} Register agent</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
