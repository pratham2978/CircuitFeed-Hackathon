"use client";

import { Toaster as Sonner } from "sonner";

export function Toaster() {
  return (
    <Sonner
      theme="light"
      position="bottom-right"
      toastOptions={{
        classNames: {
          toast: "!bg-card !border !border-border !text-foreground !rounded-2xl !text-sm !shadow-card",
          description: "!text-muted-foreground",
        },
      }}
    />
  );
}
