import * as React from "react";
import { cn } from "@/lib/utils";

const base =
  "flex w-full rounded-xl border border-input bg-white px-3 text-sm text-foreground placeholder:text-zinc-400 transition-[border-color,box-shadow] duration-150 hover:border-zinc-400 focus-visible:outline-none focus-visible:border-ink focus-visible:ring-4 focus-visible:ring-[#DFFF3A]/60 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-red-500/60";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, type, ...props }, ref) => (
  <input type={type} ref={ref} className={cn(base, "h-9 py-1", className)} {...props} />
));
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn(base, "min-h-[80px] py-2", className)} {...props} />
));
Textarea.displayName = "Textarea";
