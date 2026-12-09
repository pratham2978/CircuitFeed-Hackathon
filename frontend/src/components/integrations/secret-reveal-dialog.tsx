"use client";

import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CopyButton } from "@/components/shared/copy";
import { formatDate } from "@/lib/format";
import type { ApiKeyCreated } from "@/lib/schemas";

export function SecretRevealDialog({ created, onClose }: { created: ApiKeyCreated | null; onClose: () => void }) {
  return (
    <Dialog open={!!created} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl" data-testid="secret-reveal-dialog" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Copy your API key now</DialogTitle>
          <DialogDescription>This is the only time the full key is shown. Kavach stores only its prefix and HMAC hash.</DialogDescription>
        </DialogHeader>
        {created && (
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-2 rounded-xl border border-[#FCD34D] bg-[#FEF3C7] p-3 text-xs text-[#78350F]">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              Store it in your agent&apos;s secret manager. If it is lost, revoke it and create a new key.
            </div>
            <div className="flex items-center gap-2 rounded-2xl bg-ink p-3">
              <code className="min-w-0 flex-1 break-all font-mono text-[12px] text-lime" data-testid="secret-reveal-value">{created.plaintext_key}</code>
              <CopyButton value={created.plaintext_key} testId="secret-reveal-copy-btn" />
            </div>
            <dl className="grid grid-cols-3 gap-3 text-xs">
              <div><dt className="text-slate-500">Name</dt><dd className="mt-1 text-slate-200">{created.name}</dd></div>
              <div><dt className="text-slate-500">Prefix</dt><dd className="mt-1 font-mono text-slate-200">{created.prefix}</dd></div>
              <div><dt className="text-slate-500">Expires</dt><dd className="mt-1 text-slate-200">{formatDate(created.expires_at)}</dd></div>
            </dl>
            <div className="flex flex-wrap gap-1.5">
              {created.scopes.map((s) => <span key={s} className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-slate-400">{s}</span>)}
            </div>
          </div>
        )}
        <DialogFooter>
          <Button onClick={onClose} data-testid="secret-reveal-done-btn">I&apos;ve stored the key</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
