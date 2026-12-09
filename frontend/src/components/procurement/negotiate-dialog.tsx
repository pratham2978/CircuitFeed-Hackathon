"use client";

import { useEffect, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Field } from "@/components/shared/states";
import { SegmentedControl } from "@/components/shared/filters";
import { UnoRouterRoutingPill } from "@/components/shared/unorouter-badge";
import { errorMessage, quotationsApi, unorouterApi } from "@/lib/api";
import { isMocked } from "@/lib/config";
import { validate, type FieldErrors } from "@/lib/forms";
import { formatMoney } from "@/lib/format";
import { NegotiateSchema, type ComparisonRow, type UnoRouterRouting } from "@/lib/schemas";

type Action = "counter" | "accept" | "reject";

export function NegotiateDialog({ row, budget, onClose, onDone }: { row: ComparisonRow | null; budget: number; onClose: () => void; onDone: () => void }) {
  const [action, setAction] = useState<Action>("counter");
  const [price, setPrice] = useState("");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [reasoning, setReasoning] = useState("");
  const [routing, setRouting] = useState<UnoRouterRouting | null>(null);

  useEffect(() => {
    if (row) {
      const target = Math.round(Math.min(row.total_price, budget) * 0.95);
      setAction("counter");
      setPrice(String(target));
      setMessage(`Can confirm the order immediately at ₹${target.toLocaleString("en-IN")}.`);
      setErrors({});
      setReasoning("");
      setRouting(null);
    }
  }, [row, budget]);

  const suggestWithUnoRouter = async () => {
    if (!row || isMocked("/quotations")) return;
    setSuggesting(true);
    try {
      const res = await unorouterApi.negotiateSuggest(row.quotation_id);
      setAction(res.suggestion.action);
      if (res.suggestion.proposed_price != null) setPrice(String(res.suggestion.proposed_price));
      setMessage(res.suggestion.message);
      setReasoning(res.suggestion.reasoning);
      setRouting(res.routing);
      setErrors({});
      toast.success("UnoRouter counteroffer prepared", { description: res.routing.resolved_model });
    } catch (err) {
      toast.error("Suggestion failed", { description: errorMessage(err) });
    } finally {
      setSuggesting(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!row) return;
    const result = validate(NegotiateSchema, { action, message, proposed_price: action === "counter" ? Number(price) || undefined : undefined });
    if (!result.success) return setErrors(result.errors);
    setErrors({});
    setPending(true);
    try {
      await quotationsApi.negotiate(row.quotation_id, result.data);
      toast.success(action === "counter" ? "Counteroffer sent" : action === "accept" ? "Quotation accepted" : "Quotation rejected", { description: row.supplier_name });
      onDone();
    } catch (err) {
      toast.error("Policy engine rejected the round", { description: errorMessage(err) });
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={!!row} onOpenChange={(o) => !o && onClose()}>
      <DialogContent data-testid="negotiate-dialog">
        <DialogHeader>
          <DialogTitle>Negotiate with {row?.supplier_name}</DialogTitle>
          <DialogDescription>Current offer {formatMoney(row?.total_price)} · RFQ budget {formatMoney(budget)}. Rounds are bounded by your policy.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SegmentedControl value={action} onChange={setAction} testId="negotiate-action" options={[{ value: "counter", label: "Counter" }, { value: "accept", label: "Accept" }, { value: "reject", label: "Reject" }]} />
            {!isMocked("/quotations") && (
              <Button type="button" size="sm" variant="lime" disabled={suggesting} onClick={suggestWithUnoRouter} data-testid="negotiate-unorouter-suggest-btn">
                {suggesting ? <Loader2 className="animate-spin" /> : <Sparkles />} Suggest via UnoRouter
              </Button>
            )}
          </div>
          {reasoning && <p className="rounded-xl border border-border bg-paper px-3 py-2 text-xs text-slate-300">{reasoning}</p>}
          <UnoRouterRoutingPill routing={routing} />
          {action === "counter" && (
            <Field label="Proposed total price (₹)" htmlFor="negotiate-price" error={errors.proposed_price}>
              <Input id="negotiate-price" type="number" value={price} onChange={(e) => setPrice(e.target.value)} className="tabular" data-testid="negotiate-price-input" />
            </Field>
          )}
          <Field label="Message" htmlFor="negotiate-message" error={errors.message}>
            <Textarea id="negotiate-message" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} data-testid="negotiate-message-input" />
          </Field>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose} data-testid="negotiate-cancel-btn">Cancel</Button>
            <Button type="submit" disabled={pending} data-testid="negotiate-submit-btn">{pending && <Loader2 className="animate-spin" />} Submit round</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
