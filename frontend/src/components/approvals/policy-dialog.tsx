"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/shared/states";
import { errorMessage, policiesApi } from "@/lib/api";
import { splitList, validate, type FieldErrors } from "@/lib/forms";
import { PolicyUpdateSchema, type Policy } from "@/lib/schemas";

export function PolicyDialog({ policy, open, onOpenChange, onSaved }: { policy: Policy; open: boolean; onOpenChange: (o: boolean) => void; onSaved: (p: Policy) => void }) {
  const [v, setV] = useState({ ...policy, allowed: policy.allowed_categories.join(", ") });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (open) setV({ ...policy, allowed: policy.allowed_categories.join(", ") });
  }, [open, policy]);

  const num = (k: "max_auto_rfq_budget" | "max_auto_negotiation_budget" | "max_negotiation_rounds") => (e: React.ChangeEvent<HTMLInputElement>) =>
    setV((p) => ({ ...p, [k]: e.target.value === "" ? NaN : Number(e.target.value) }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { allowed, ...rest } = v;
    const result = validate(PolicyUpdateSchema, { ...rest, allowed_categories: splitList(allowed) });
    if (!result.success) return setErrors(result.errors);
    setErrors({});
    setPending(true);
    try {
      const saved = await policiesApi.update(result.data);
      toast.success("Policy updated");
      onSaved(saved);
    } catch (err) {
      toast.error("Could not update policy", { description: errorMessage(err) });
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="policy-dialog">
        <DialogHeader>
          <DialogTitle>Business policy</DialogTitle>
          <DialogDescription>Deterministic guardrails enforced by the backend policy engine (PUT /policies).</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Max auto RFQ budget (₹)" htmlFor="policy-rfq" error={errors.max_auto_rfq_budget}>
            <Input id="policy-rfq" type="number" value={Number.isNaN(v.max_auto_rfq_budget) ? "" : v.max_auto_rfq_budget} onChange={num("max_auto_rfq_budget")} className="tabular" data-testid="policy-rfq-budget-input" />
          </Field>
          <Field label="Max auto-negotiation budget (₹)" htmlFor="policy-neg" error={errors.max_auto_negotiation_budget}>
            <Input id="policy-neg" type="number" value={Number.isNaN(v.max_auto_negotiation_budget) ? "" : v.max_auto_negotiation_budget} onChange={num("max_auto_negotiation_budget")} className="tabular" data-testid="policy-negotiation-budget-input" />
          </Field>
          <Field label="Max negotiation rounds" htmlFor="policy-rounds" error={errors.max_negotiation_rounds}>
            <Input id="policy-rounds" type="number" value={Number.isNaN(v.max_negotiation_rounds) ? "" : v.max_negotiation_rounds} onChange={num("max_negotiation_rounds")} className="tabular" data-testid="policy-rounds-input" />
          </Field>
          <Field label="Allowed categories" htmlFor="policy-categories" hint="Comma separated">
            <Input id="policy-categories" value={v.allowed} onChange={(e) => setV((p) => ({ ...p, allowed: e.target.value }))} data-testid="policy-categories-input" />
          </Field>
          <label className="flex items-center gap-2 text-xs text-slate-300 sm:col-span-2">
            <Checkbox checked={v.require_human_po_approval} onCheckedChange={(c) => setV((p) => ({ ...p, require_human_po_approval: !!c }))} data-testid="policy-po-approval-checkbox" />
            Require human approval for purchase orders
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-300 sm:col-span-2">
            <Checkbox checked={v.require_human_payment_approval} onCheckedChange={(c) => setV((p) => ({ ...p, require_human_payment_approval: !!c }))} data-testid="policy-payment-approval-checkbox" />
            Require human approval for payments
          </label>
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} data-testid="policy-cancel-btn">Cancel</Button>
            <Button type="submit" disabled={pending} data-testid="policy-save-btn">{pending && <Loader2 className="animate-spin" />} Save policy</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
