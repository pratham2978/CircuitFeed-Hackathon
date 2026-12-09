"use client";

import { Bot, KeyRound, ShieldCheck, User, Workflow } from "lucide-react";
import type { AuditLog } from "@/lib/schemas";
import { humanize, timeAgo } from "@/lib/format";
import { StatusBadge } from "@/components/shared/status-badge";

const ACTOR_ICON = { agent: Bot, user: User, api_key: KeyRound, system: Workflow } as const;

export function AuditFeed({ logs, testId = "audit-feed" }: { logs: AuditLog[]; testId?: string }) {
  return (
    <ol className="relative flex flex-col" data-testid={testId}>
      {logs.map((log, i) => {
        const Icon = ACTOR_ICON[log.actor_type as keyof typeof ACTOR_ICON] ?? ShieldCheck;
        return (
          <li key={log.id} className="relative flex gap-3 py-2.5" data-testid={`${testId}-item-${i}`}>
            {i < logs.length - 1 && <span className="absolute left-[13px] top-9 h-[calc(100%-24px)] w-px bg-border" />}
            <span className="relative z-10 mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-background">
              <Icon className="h-3.5 w-3.5 text-slate-400" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-mono text-[12px] text-slate-200">{log.action}</span>
                {log.outcome && <StatusBadge status={log.outcome} />}
              </div>
              <p className="mt-0.5 truncate text-xs text-slate-500">
                {log.actor_name ?? humanize(log.actor_type)} · {humanize(log.resource_type)} · {timeAgo(log.created_at)}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
