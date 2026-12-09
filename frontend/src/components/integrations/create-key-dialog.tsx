"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, FieldError } from "@/components/shared/states";
import { validate, type FieldErrors } from "@/lib/forms";
import { SCOPE_PRESETS } from "@/lib/mcp";
import { ApiKeyCreateSchema, PERMISSION_SCOPES, type ApiKeyCreate, type Scope } from "@/lib/schemas";
import { cn } from "@/lib/utils";

const EXPIRY = [7, 30, 90, 365];

export function CreateKeyDialog({ open, onOpenChange, onSubmit }: { open: boolean; onOpenChange: (o: boolean) => void; onSubmit: (input: ApiKeyCreate) => Promise<void> }) {
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<Scope[]>(SCOPE_PRESETS[0].scopes);
  const [days, setDays] = useState("30");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);

  const toggle = (s: Scope) => setScopes((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = validate(ApiKeyCreateSchema, { name, scopes, expires_in_days: Number(days) });
    if (!result.success) return setErrors(result.errors);
    setErrors({});
    setPending(true);
    try {
      await onSubmit(result.data);
      setName("");
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl" data-testid="create-key-dialog">
        <DialogHeader>
          <DialogTitle>Create scoped API key</DialogTitle>
          <DialogDescription>Keys authenticate external MCP agents. The secret is shown once and only its hash is stored.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_150px]">
            <Field label="Key name" htmlFor="key-name" error={errors.name}>
              <Input id="key-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Claude Desktop — Ops" data-testid="key-name-input" />
            </Field>
            <Field label="Expires in" htmlFor="key-expiry">
              <Select value={days} onValueChange={setDays}>
                <SelectTrigger id="key-expiry" data-testid="key-expiry-select"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {EXPIRY.map((d) => <SelectItem key={d} value={String(d)} data-testid={`key-expiry-${d}`}>{d} days</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-300">Permission scopes <span className="text-slate-500">({scopes.length})</span></p>
              <div className="flex gap-1">
                {SCOPE_PRESETS.map((p) => (
                  <Button key={p.id} type="button" variant="ghost" size="sm" onClick={() => setScopes(p.scopes)} data-testid={`scope-preset-${p.id}`}>{p.label}</Button>
                ))}
              </div>
            </div>
            <div className="mt-2 grid grid-cols-1 gap-1 rounded-md border border-border bg-background/40 p-2 sm:grid-cols-2" data-testid="scope-grid">
              {PERMISSION_SCOPES.map((s) => (
                <label key={s} className={cn("flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 transition-colors hover:bg-slate-800/50", scopes.includes(s) && "bg-slate-800/40")}>
                  <Checkbox checked={scopes.includes(s)} onCheckedChange={() => toggle(s)} data-testid={`scope-checkbox-${s.replace(":", "-")}`} />
                  <span className="font-mono text-[12px] text-slate-300">{s}</span>
                </label>
              ))}
            </div>
            <FieldError message={errors.scopes} testId="key-scopes-error" />
          </div>

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} data-testid="create-key-cancel-btn">Cancel</Button>
            <Button type="submit" disabled={pending} data-testid="create-key-submit-btn">{pending && <Loader2 className="animate-spin" />} Generate key</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
