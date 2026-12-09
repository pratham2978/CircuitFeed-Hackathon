import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-4 whitespace-nowrap shadow-candy",
  {
    variants: {
      tone: {
        neutral: "border-[#D4D2C9] bg-[#EFECE3] text-[#3F3F46]",
        success: "border-[#B8EB4A] bg-[#D2F87A] text-[#143805]",
        info: "border-[#93C5FD] bg-[#CBE4FF] text-[#1E40AF]",
        warning: "border-[#FCD34D] bg-[#FDE68A] text-[#78350F]",
        danger: "border-[#FCA598] bg-[#FFE2DC] text-[#991B1B]",
        violet: "border-[#DDD6FE] bg-[#E7DCFF] text-[#4C1D95]",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export type BadgeTone = NonNullable<VariantProps<typeof badgeVariants>["tone"]>;

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
