"use client";

import { ShieldCheck, Sparkles } from "lucide-react";
import type { UnoRouterRouting } from "@/lib/schemas";

export const UNOROUTER_FREE_PRESETS = [
  { id: "gemma-4-12b:free", label: "Gemma 4 12B (:free)" },
  { id: "gemini-3.5-flash-lite:free", label: "Gemini 3.5 Flash Lite (:free)" },
  { id: "allam-2-7b:free", label: "Allam 2 7B (:free)" },
  { id: "gemini-2.5-flash:free", label: "Gemini 2.5 Flash (:free)" },
  { id: "gpt-4o:free", label: "GPT-4o (:free)" },
  { id: "claude-haiku-5-5:free", label: "Claude Haiku 5.5 (:free)" },
  { id: "deepseek-v4.1-flash:free", label: "DeepSeek V4.1 Flash (:free)" },
  { id: "glm-5.3-flash:free", label: "GLM 5.3 Flash (:free)" },
] as const;

export function UnoRouterRoutingPill({ routing }: { routing?: Partial<UnoRouterRouting> | null }) {
  if (!routing?.resolved_model) return null;
  const hops = Array.isArray(routing.attempts) ? routing.attempts.length : 1;
  return (
    <div
      className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-[#C5E81F] bg-lime-soft/50 px-2.5 py-1.5 text-[11px] text-ink"
      data-testid="unorouter-routing-pill"
    >
      <span className="inline-flex items-center gap-1 font-semibold">
        <Sparkles className="h-3 w-3" /> {routing.resolved_model}
      </span>
      <span className="text-slate-400">·</span>
      <span className="tabular">{routing.latency_ms ?? 0} ms</span>
      {hops > 1 && (
        <>
          <span className="text-slate-400">·</span>
          <span>routed in {hops} hops</span>
        </>
      )}
      <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-emerald-300 border border-border">
        <ShieldCheck className="h-3 w-3" /> $0.00 (:free)
      </span>
    </div>
  );
}
