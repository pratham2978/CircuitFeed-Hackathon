"use client";

import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const SQUIRCLES = [
  "bg-lime border-[#C5E81F] text-ink",
  "bg-[#CBE4FF] border-[#93C5FD] text-[#1E40AF]",
  "bg-coral-soft border-[#FCA598] text-[#991B1B]",
  "bg-[#E7DCFF] border-[#DDD6FE] text-[#4C1D95]",
];

export function KpiCard({ label, value, hint, icon: Icon, loading, testId, index = 0 }: { label: string; value: React.ReactNode; hint?: string; icon: LucideIcon; loading?: boolean; testId: string; index?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: index * 0.05 }}
      whileHover={{ y: -2 }}
      className="group rounded-[20px] border border-border bg-white p-5 shadow-card"
      data-testid={testId}
    >
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-zinc-500">{label}</p>
        <span className={cn("flex h-9 w-9 items-center justify-center rounded-xl border shadow-candy transition-transform group-hover:-rotate-6", SQUIRCLES[index % SQUIRCLES.length])}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
      {loading ? <Skeleton className="mt-3 h-9 w-16" /> : <p className="tabular mt-2 text-[34px] font-bold leading-tight text-ink" data-testid={`${testId}-value`}>{value}</p>}
      {hint && <p className="mt-1 text-[11px] text-zinc-500">{hint}</p>}
    </motion.div>
  );
}
