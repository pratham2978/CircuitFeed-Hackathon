import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold transition-[background-color,border-color,color,opacity,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-ink text-white shadow-tactile hover:bg-black hover:-translate-y-px",
        lime: "bg-lime text-ink border border-[#C5E81F] shadow-candy hover:-translate-y-px",
        secondary: "border border-[#D4D2C9] bg-white text-ink shadow-candy hover:bg-paper hover:-translate-y-px",
        ghost: "text-zinc-600 hover:bg-[#EFECE3] hover:text-ink",
        destructive: "bg-coral-soft text-[#991B1B] border border-[#FCA598] shadow-candy hover:bg-[#FFD3CA]",
        success: "bg-lime-soft text-[#143805] border border-[#B8EB4A] shadow-candy hover:bg-[#C4F05E]",
        link: "text-primary underline-offset-4 hover:underline px-0",
      },
      size: {
        default: "h-[38px] px-4",
        sm: "h-8 px-3 text-xs",
        lg: "h-11 px-6",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild = false, ...props }, ref) => {
  const Comp = asChild ? Slot : "button";
  return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
});
Button.displayName = "Button";

export { buttonVariants };
