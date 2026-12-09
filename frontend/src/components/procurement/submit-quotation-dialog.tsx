"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field } from "@/components/shared/states";
import { useAuth } from "@/components/auth/auth-provider";
import { agentsApi, errorMessage, quotationsApi, QuotationSubmitSchema } from "@/lib/api";
import { config } from "@/lib/config";
import { useApi } from "@/lib/hooks/use-api";
import { validate, type FieldErrors } from "@/lib/forms";
import type { Rfq } from "@/lib/schemas";

const toLocal = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export function SubmitQuotationDialog({ rfq, open, onOpenChange, onDone }: { rfq: Rfq; open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const { activeBusiness } = useAuth();
  const me = activeBusiness?.id ?? "";
  const canRead = Boolean(me) || config.allMocked;
  const agents = useApi(
    () => (open ? agentsApi.list({ business_id: me }) : Promise.resolve(null)),
    [open, me],
    { enabled: open && canRead },
  );
  const item = rfq.items[0];
  const [agentId, setAgentId] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const [qty, setQty] = useState(String(item?.quantity ?? ""));
  const [eta, setEta] = useState(toLocal(rfq.delivery_by));
  const [validUntil, setValidUntil] = useState(toLocal(new Date(Date.now() + 86400_000).toISOString()));
  const [terms, setTerms] = useState("UPI on delivery");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);
  const unitNum = Number(unitPrice) || 0;
  const qtyNum = Number(qty) || 0;
  const total = Math.round(unitNum * qtyNum * 100) / 100;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = validate(QuotationSubmitSchema, {
      supplier_agent_id: agentId || null, total_price: total, currency: rfq.currency, available_quantity: qtyNum,
      delivery_eta: eta ? new Date(eta).toISOString() : "", valid_until: validUntil ? new Date(validUntil).toISOString() : "", terms,
      items: [{ name: item?.name ?? rfq.title, quantity: qtyNum, unit: item?.unit ?? "unit", unit_price: unitNum }],
    });
    if (!result.success) return setErrors(result.errors);
    setErrors({});
    setPending(true);
    try {
      await quotationsApi.submit(rfq.id, result.data);
      toast.success("Quotation submitted", { description: rfq.title });
      onDone();
    } catch (err) {
      toast.error("Could not submit quotation", { description: errorMessage(err) });
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl" data-testid="submit-quotation-dialog">
        <DialogHeader>
          <DialogTitle>Submit quotation</DialogTitle>
          <DialogDescription>Respond to “{rfq.title}” as a supplier (POST /rfqs/{"{rfq_id}"}/quotations).</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Responding agent" htmlFor="quote-agent" error={errors.supplier_agent_id} className="sm:col-span-2">
            <Select value={agentId} onValueChange={setAgentId}>
              <SelectTrigger id="quote-agent" data-testid="quote-agent-select"><SelectValue placeholder="Select one of your agents" /></SelectTrigger>
              <SelectContent>
                {agents.data?.items.map((a) => <SelectItem key={a.id} value={a.id} data-testid={`quote-agent-${a.id}`}>{a.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label={`Unit price (₹ / ${item?.unit ?? "unit"})`} htmlFor="quote-unit-price" error={errors["items.0.unit_price"] ?? errors.total_price}>
            <Input id="quote-unit-price" type="number" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} className="tabular" data-testid="quote-unit-price-input" />
          </Field>
          <Field label="Available quantity" htmlFor="quote-qty" error={errors.available_quantity}>
            <Input id="quote-qty" type="number" value={qty} onChange={(e) => setQty(e.target.value)} className="tabular" data-testid="quote-qty-input" />
          </Field>
          <Field label="Delivery ETA" htmlFor="quote-eta" error={errors.delivery_eta}>
            <Input id="quote-eta" type="datetime-local" value={eta} onChange={(e) => setEta(e.target.value)} data-testid="quote-eta-input" />
          </Field>
          <Field label="Valid until" htmlFor="quote-valid" error={errors.valid_until}>
            <Input id="quote-valid" type="datetime-local" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} data-testid="quote-valid-input" />
          </Field>
          <Field label="Terms" htmlFor="quote-terms" className="sm:col-span-2">
            <Textarea id="quote-terms" rows={2} value={terms} onChange={(e) => setTerms(e.target.value)} data-testid="quote-terms-input" />
          </Field>
          <p className="tabular text-sm text-slate-300 sm:col-span-2" data-testid="quote-total">Total: ₹{total.toLocaleString("en-IN")}</p>
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} data-testid="submit-quotation-cancel-btn">Cancel</Button>
            <Button type="submit" disabled={pending} data-testid="submit-quotation-btn">{pending && <Loader2 className="animate-spin" />} Submit quotation</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
