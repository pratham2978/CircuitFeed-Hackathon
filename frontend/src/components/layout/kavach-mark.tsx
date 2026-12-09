import { cn } from "@/lib/utils";

export function KavachMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={cn("h-6 w-6", className)} aria-hidden>
      <path d="M12 2.5 4 5.6v6.1c0 4.7 3.3 8.7 8 9.8 4.7-1.1 8-5.1 8-9.8V5.6L12 2.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx="12" cy="9" r="1.6" fill="currentColor" />
      <circle cx="8.6" cy="14" r="1.4" fill="currentColor" />
      <circle cx="15.4" cy="14" r="1.4" fill="currentColor" />
      <path d="M12 9 8.6 14M12 9l3.4 5M8.6 14h6.8" stroke="currentColor" strokeWidth="1.1" />
    </svg>
  );
}
