"use client";

import { useState } from "react";
import { KeyRound, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { Mono } from "@/components/shared/copy";
import { formatDate, timeAgo } from "@/lib/format";
import { apiKeyState, type ApiKey } from "@/lib/schemas";

export function ApiKeyTable({ keys, onRevoke, onCreate }: { keys: ApiKey[]; onRevoke: (key: ApiKey) => Promise<void>; onCreate: () => void }) {
  const [confirm, setConfirm] = useState<ApiKey | null>(null);
  const [pending, setPending] = useState(false);

  if (!keys.length) {
    return <EmptyState icon={KeyRound} title="No API keys yet" description="Create a scoped key to connect Claude, a Python agent or any MCP client." action={<Button size="sm" onClick={onCreate} data-testid="empty-create-key-btn"><Plus /> Create key</Button>} />;
  }

  const revoke = async () => {
    if (!confirm) return;
    setPending(true);
    try {
      await onRevoke(confirm);
      setConfirm(null);
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <Table data-testid="api-key-table">
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Prefix</TableHead>
            <TableHead>Scopes</TableHead>
            <TableHead>Expires</TableHead>
            <TableHead>Last used</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {keys.map((k) => {
            const state = apiKeyState(k);
            return (
              <TableRow key={k.id} data-testid={`api-key-row-${k.id}`}>
                <TableCell className="font-medium text-slate-100">{k.name}</TableCell>
                <TableCell><Mono>{k.prefix}_••••</Mono></TableCell>
                <TableCell>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="cursor-default text-xs text-slate-300 underline decoration-dotted underline-offset-4" data-testid={`api-key-scopes-${k.id}`}>{k.scopes.length} scopes</span>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-xs font-mono text-[11px]">{k.scopes.join(", ")}</TooltipContent>
                  </Tooltip>
                </TableCell>
                <TableCell className="whitespace-nowrap text-xs text-slate-400">{formatDate(k.expires_at)}</TableCell>
                <TableCell className="whitespace-nowrap text-xs text-slate-400">{k.last_used_at ? timeAgo(k.last_used_at) : "Never"}</TableCell>
                <TableCell><StatusBadge status={state} testId={`api-key-status-${k.id}`} /></TableCell>
                <TableCell className="text-right">
                  <Button variant="destructive" size="sm" disabled={state === "revoked"} onClick={() => setConfirm(k)} data-testid={`revoke-key-btn-${k.id}`}>Revoke</Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <Dialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent data-testid="revoke-key-dialog">
          <DialogHeader>
            <DialogTitle>Revoke “{confirm?.name}”?</DialogTitle>
            <DialogDescription>Agents using <span className="font-mono">{confirm?.prefix}</span> lose access immediately. This cannot be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setConfirm(null)} data-testid="revoke-key-cancel-btn">Cancel</Button>
            <Button variant="destructive" onClick={revoke} disabled={pending} data-testid="revoke-key-confirm-btn">{pending && <Loader2 className="animate-spin" />} Revoke key</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
