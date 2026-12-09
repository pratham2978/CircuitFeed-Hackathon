"use client";

import { AlertTriangle, FlaskConical, Inbox, RotateCw } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export function SimulatedNotice({ area }: { area: string }) {
  return (
    <div
      className="mb-4 flex items-center gap-2 rounded-2xl border border-amber-400/40 bg-[#FEF3C7]/70 px-3.5 py-2 text-xs text-[#78350F]"
      data-testid="simulated-mode-notice"
    >
      <FlaskConical className="h-3.5 w-3.5 shrink-0 text-amber-300" />
      <span>
        <strong>Simulated demo data:</strong> {area} runs in the browser mock router (<code>src/lib/mocks</code>) and is not persisted to Supabase. Business Network, Agent Registry, and API Keys are live.
      </span>
    </div>
  );
}

export function EmptyState({ title, description, icon: Icon = Inbox, action, testId }: { title: string; description?: string; icon?: LucideIcon; action?: React.ReactNode; testId?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center" data-testid={testId ?? "empty-state"}>
      <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-background/50">
        <Icon className="h-4 w-4 text-slate-500" />
      </div>
      <p className="mt-1 text-sm font-medium text-slate-200">{title}</p>
      {description && <p className="max-w-sm text-xs text-muted-foreground">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center" data-testid="error-state">
      <AlertTriangle className="h-5 w-5 text-red-400" />
      <p className="text-sm text-red-200">{message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} data-testid="error-retry-btn">
          <RotateCw /> Retry
        </Button>
      )}
    </div>
  );
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-2 p-4" data-testid="list-skeleton">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}

export function FieldError({ message, testId }: { message?: string; testId?: string }) {
  if (!message) return null;
  return <p className="text-[11px] text-red-300" data-testid={testId}>{message}</p>;
}

export function Field({ label, htmlFor, error, hint, children, className }: { label: string; htmlFor?: string; error?: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col gap-1.5 ${className ?? ""}`}>
      <label htmlFor={htmlFor} className="text-xs font-medium text-slate-300">{label}</label>
      {children}
      {error ? <FieldError message={error} testId={htmlFor ? `${htmlFor}-error` : undefined} /> : hint && <p className="text-[11px] text-slate-500">{hint}</p>}
    </div>
  );
}
