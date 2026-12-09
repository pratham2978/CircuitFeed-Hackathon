"use client";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CodeBlock } from "@/components/shared/copy";
import { formatDateTime } from "@/lib/format";
import type { AuditLog } from "@/lib/schemas";

export function PayloadDialog({ log, onClose }: { log: AuditLog | null; onClose: () => void }) {
  return (
    <Dialog open={!!log} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl" data-testid="audit-payload-dialog">
        <DialogHeader>
          <DialogTitle className="font-mono text-sm">{log?.action}</DialogTitle>
          <DialogDescription>{log && `${log.actor_name ?? log.actor_type} · ${formatDateTime(log.created_at)}`}</DialogDescription>
        </DialogHeader>
        {log && <CodeBlock code={JSON.stringify(log, null, 2)} testId="audit-payload-json" />}
      </DialogContent>
    </Dialog>
  );
}
