"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { Field } from "@/components/shared/states";
import { approvalsApi, errorMessage } from "@/lib/api";
import { validate, type FieldErrors } from "@/lib/forms";
import { formatMoney } from "@/lib/format";
import { ApproveSchema, RejectSchema, type Approval } from "@/lib/schemas";

export type Decision = "approve" | "reject";

export function DecisionDialog({ approval, decision, onClose, onDone }: { approval: Approval | null; decision: Decision | null; onClose: () => void; onDone: (a: Approval) => void }) {
  const [text, setText] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);
  const approve = decision === "approve";

  useEffect(() => {
    if (approval && decision) {
      setText(approve ? `Approved within budget (${formatMoney(approval.amount)})` : "");
      setErrors({});
    }
  }, [approval, decision, approve]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approval) return;
    const result = approve ? validate(ApproveSchema, { comment: text }) : validate(RejectSchema, { reason: text });
    if (!result.success) return setErrors(result.errors);
    setErrors({});
    setPending(true);
    try {
      const updated = approve ? await approvalsApi.approve(approval.id, text) : await approvalsApi.reject(approval.id, text);
      toast.success(approve ? "Purchase approved — PO created" : "Purchase rejected", { description: approval.rfq_title ?? undefined });
      onDone(updated);
    } catch (err) {
      toast.error("Decision failed", { description: errorMessage(err) });
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={!!approval && !!decision} onOpenChange={(o) => !o && onClose()}>
      <DialogContent data-testid="decision-dialog">
        <DialogHeader>
          <DialogTitle>{approve ? "Approve purchase" : "Reject purchase"}</DialogTitle>
          <DialogDescription>
            {approval?.supplier_business_name} · {formatMoney(approval?.amount)}. {approve ? "Approval creates a purchase order and an audit record." : "The supplier and buyer agent will be notified."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <Field label={approve ? "Comment (optional)" : "Reason"} htmlFor="decision-text" error={errors.comment ?? errors.reason}>
            <Textarea id="decision-text" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={approve ? "" : "e.g. Delivery window too late"} data-testid="decision-text-input" />
          </Field>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose} data-testid="decision-cancel-btn">Cancel</Button>
            <Button type="submit" variant={approve ? "success" : "destructive"} disabled={pending} data-testid="decision-confirm-btn">
              {pending && <Loader2 className="animate-spin" />} {approve ? "Approve & create PO" : "Reject"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
