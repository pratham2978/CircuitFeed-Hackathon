"use client";

import { useEffect, useState } from "react";
import { BadgeCheck, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ListSkeleton, FieldError } from "@/components/shared/states";
import { useAuth } from "@/components/auth/auth-provider";
import { businessesApi, errorMessage, rfqsApi } from "@/lib/api";
import { config } from "@/lib/config";
import { useApi } from "@/lib/hooks/use-api";
import type { Rfq } from "@/lib/schemas";

export function SendRfqDialog({ rfq, open, onOpenChange, onSent }: { rfq: Rfq; open: boolean; onOpenChange: (o: boolean) => void; onSent: (rfq: Rfq) => void }) {
  const { activeBusiness } = useAuth();
  const me = activeBusiness?.id ?? "";
  const canRead = Boolean(me) || config.allMocked;
  const suppliers = useApi(
    () => (open ? businessesApi.list({ category: rfq.category, limit: 50 }) : Promise.resolve(null)),
    [open, rfq.category],
    { enabled: open && canRead },
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const options = suppliers.data?.items.filter((b) => b.id !== me) ?? [];

  useEffect(() => {
    if (open) setSelected(rfq.recipients.map((r) => r.business_id));
  }, [open, rfq.recipients]);

  const send = async () => {
    if (!selected.length) return setError("Select at least one supplier");
    setError(undefined);
    setPending(true);
    try {
      const updated = await rfqsApi.send(rfq.id, selected);
      toast.success("RFQ dispatched", { description: `Sent to ${updated.recipients.length} suppliers via the gateway.` });
      onSent(updated);
    } catch (e) {
      toast.error("Policy engine blocked dispatch", { description: errorMessage(e) });
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="send-rfq-dialog">
        <DialogHeader>
          <DialogTitle>Send “{rfq.title}”</DialogTitle>
          <DialogDescription>Suppliers discovered in “{rfq.category}”. Dispatch is checked by the policy engine.</DialogDescription>
        </DialogHeader>
        <div className="rounded-md border border-border">
          {suppliers.loading ? <ListSkeleton rows={3} /> : !options.length ? (
            <p className="p-4 text-xs text-slate-500">No suppliers found in this category.</p>
          ) : (
            <ul className="max-h-72 divide-y divide-border overflow-y-auto scrollbar-thin">
              {options.map((b) => (
                <li key={b.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-800/30">
                    <Checkbox
                      checked={selected.includes(b.id)}
                      onCheckedChange={() => setSelected((p) => (p.includes(b.id) ? p.filter((x) => x !== b.id) : [...p, b.id]))}
                      data-testid={`send-rfq-supplier-${b.id}`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 text-sm text-slate-100">{b.name}{b.verification_status === "verified" && <BadgeCheck className="h-3.5 w-3.5 text-sky-400" />}</p>
                      <p className="truncate text-xs text-slate-500">{b.location} · {b.capabilities.slice(0, 3).join(", ")}</p>
                    </div>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
        <FieldError message={error} testId="send-rfq-error" />
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)} data-testid="send-rfq-cancel-btn">Cancel</Button>
          <Button onClick={send} disabled={pending} data-testid="send-rfq-confirm-btn">{pending ? <Loader2 className="animate-spin" /> : <Send />} Send to {selected.length} suppliers</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
