"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function CopyButton({ value, label, testId, className }: { value: string; label?: string; testId?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const el = document.createElement("textarea");
      el.value = value;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      el.remove();
    }
    setCopied(true);
    toast.success("Copied to clipboard");
    setTimeout(() => setCopied(false), 1600);
  };
  return (
    <Button type="button" variant="secondary" size={label ? "sm" : "icon"} onClick={copy} data-testid={testId} className={cn(!label && "h-8 w-8", className)} aria-label="Copy">
      {copied ? <Check className="text-emerald-400" /> : <Copy />}
      {label}
    </Button>
  );
}

export function CodeBlock({ code, testId }: { code: string; testId?: string }) {
  return (
    <div className="relative rounded-2xl border border-ink bg-ink" data-testid={testId}>
      <div className="absolute right-2 top-2">
        <CopyButton value={code} testId={testId ? `${testId}-copy` : undefined} />
      </div>
      <pre className="overflow-x-auto p-4 pr-14 font-mono text-[12px] leading-relaxed text-zinc-200 scrollbar-thin">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function Mono({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("font-mono text-[12px] text-slate-400", className)}>{children}</span>;
}
