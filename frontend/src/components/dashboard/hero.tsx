"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, BadgeCheck, FileText, PlugZap, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function Eye({ target }: { target: { x: number; y: number } | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState({ x: 0, y: 4 });
  useEffect(() => {
    if (!target || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const dx = target.x - (r.left + r.width / 2);
    const dy = target.y - (r.top + r.height / 2);
    const angle = Math.atan2(dy, dx);
    const dist = Math.min(14, Math.hypot(dx, dy) / 18);
    setOffset({ x: Math.cos(angle) * dist, y: Math.sin(angle) * dist });
  }, [target]);
  return (
    <div ref={ref} className="relative flex h-[92px] w-[68px] items-center justify-center rounded-[50%] border-2 border-ink bg-white">
      <motion.span animate={{ x: offset.x, y: offset.y }} transition={{ type: "spring", stiffness: 250, damping: 18 }} className="block h-7 w-7 rounded-full bg-ink" />
    </div>
  );
}

const PILLS = [
  { label: "RFQ sent", icon: FileText, cls: "bg-[#CBE4FF] border-[#93C5FD] text-[#1E40AF]", pos: "left-[6%] top-[18%] -rotate-12", d: 0 },
  { label: "₹1,980 quote", icon: Sparkles, cls: "bg-white border-ink text-ink", pos: "right-[8%] top-[10%] rotate-6", d: 0.4 },
  { label: "Policy passed", icon: BadgeCheck, cls: "bg-lime-soft border-[#B8EB4A] text-[#143805]", pos: "right-[2%] top-[46%] -rotate-6", d: 0.8 },
  { label: "MCP", icon: PlugZap, cls: "bg-coral border-[#D9503B] text-white", pos: "left-[2%] top-[56%] rotate-12", d: 1.2 },
];

function Mascot() {
  const [target, setTarget] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const move = (e: MouseEvent) => setTarget({ x: e.clientX, y: e.clientY });
    window.addEventListener("mousemove", move);
    return () => window.removeEventListener("mousemove", move);
  }, []);
  return (
    <div className="relative h-[240px] w-full max-w-[420px] self-end lg:h-[280px]" aria-hidden data-testid="hero-mascot">
      <motion.div initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.6, ease: "easeOut" }} className="absolute inset-x-6 bottom-0 h-[78%] rounded-t-full border-2 border-b-0 border-ink bg-lime">
        <div className="absolute left-1/2 top-[26%] flex -translate-x-1/2 gap-3">
          <Eye target={target} />
          <Eye target={target} />
        </div>
      </motion.div>
      {PILLS.map((p) => (
        <motion.span
          key={p.label}
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1, y: [0, -6, 0] }}
          transition={{ opacity: { delay: 0.3 + p.d / 3 }, scale: { delay: 0.3 + p.d / 3 }, y: { duration: 4, repeat: Infinity, delay: p.d, ease: "easeInOut" } }}
          className={cn("absolute flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold shadow-candy", p.cls, p.pos)}
        >
          <p.icon className="h-3.5 w-3.5" /> {p.label}
        </motion.span>
      ))}
    </div>
  );
}

export function DashboardHero({ pending, businessLabel }: { pending: number; businessLabel?: string }) {
  return (
    <section className="relative mb-6 overflow-hidden rounded-[28px] border border-border bg-white shadow-card" data-testid="dashboard-hero">
      <div className="flex flex-col gap-6 px-6 pt-8 sm:px-10 lg:flex-row lg:items-stretch lg:justify-between lg:pt-10">
        <div className="max-w-xl pb-2 lg:pb-10">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-500" data-testid="hero-business-label">{businessLabel ?? "Kavach Demo Workspace"}</p>
            <span className="inline-flex items-center gap-1 rounded-full border border-[#C5E81F] bg-lime-soft/60 px-2 py-0.5 text-[10px] font-semibold text-ink">
              <Sparkles className="h-2.5 w-2.5" /> Powered by UnoRouter
            </span>
          </div>
          <h1 className="mt-3 font-display text-4xl font-medium leading-[1.02] tracking-tight text-ink sm:text-5xl lg:text-6xl" data-testid="page-title">
            Policy-governed <em className="italic">agentic</em> procurement.
          </h1>
          <p className="mt-4 max-w-md text-sm text-zinc-600">
            Buyer and supplier agents route via UnoRouter, exchange structured RFQs over a transactional outbox, and enforce deterministic budget guardrails—with mandatory human-in-the-loop PO authorization
            {pending > 0 && <> (<span className="font-semibold text-ink" data-testid="hero-pending-count">{pending} pending</span>)</>}.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button asChild data-testid="dashboard-open-procurement-btn"><Link href="/procurement">Open procurement <ArrowRight /></Link></Button>
            <Button asChild variant="lime" data-testid="dashboard-review-approvals-btn"><Link href="/approvals">Review approvals</Link></Button>
          </div>
        </div>
        <Mascot />
      </div>
    </section>
  );
}
