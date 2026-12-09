"use client";

import { motion } from "framer-motion";
import { BadgeCheck, MapPin } from "lucide-react";
import type { Business } from "@/lib/schemas";
import { humanize } from "@/lib/format";
import { StatusBadge } from "@/components/shared/status-badge";

const AVATAR = [
  "bg-lime border-[#C5E81F] text-ink",
  "bg-[#CBE4FF] border-[#93C5FD] text-[#1E40AF]",
  "bg-coral-soft border-[#FCA598] text-[#991B1B]",
  "bg-[#E7DCFF] border-[#DDD6FE] text-[#4C1D95]",
  "bg-[#FDE68A] border-[#FCD34D] text-[#78350F]",
];

export function BusinessCard({ business, onOpen, index, isMe }: { business: Business; onOpen: () => void; index: number; isMe?: boolean }) {
  return (
    <motion.button
      type="button"
      onClick={onOpen}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: Math.min(index, 8) * 0.03 }}
      className="group flex h-full flex-col rounded-[20px] border border-border bg-white p-5 text-left shadow-card transition-[transform,border-color] hover:-translate-y-0.5 hover:border-zinc-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      data-testid={`business-card-${business.id}`}
    >
      <div className="flex w-full items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border text-xs font-bold shadow-candy transition-transform group-hover:-rotate-6 ${AVATAR[index % AVATAR.length]}`}>
            {business.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}
          </div>
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 truncate text-sm font-medium text-slate-100">
              {business.name}
              {business.verification_status === "verified" && <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-sky-400" aria-label="Verified" />}
            </p>
            <p className="flex items-center gap-1 text-xs text-slate-500"><MapPin className="h-3 w-3" />{business.location} · {humanize(business.category)}</p>
          </div>
        </div>
        {isMe ? <StatusBadge status="active" label="You" /> : <StatusBadge status={business.verification_status} />}
      </div>
      {business.description && <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-slate-400">{business.description}</p>}
      <div className="mt-auto flex flex-wrap gap-1.5 pt-4">
        {business.capabilities.slice(0, 4).map((c, i) => (
          <span key={c} className={`rounded-full border border-[#D4D2C9] bg-paper px-2.5 py-0.5 text-[11px] font-semibold text-zinc-700 shadow-candy transition-transform ${i % 2 ? "group-hover:rotate-2" : "group-hover:-rotate-2"}`}>{c.replace(/_/g, " ")}</span>
        ))}
      </div>
    </motion.button>
  );
}
