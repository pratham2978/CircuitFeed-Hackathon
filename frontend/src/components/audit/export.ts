import type { AuditLog } from "@/lib/schemas";

const COLUMNS = ["created_at", "actor_type", "actor_name", "action", "resource_type", "resource_id", "outcome"] as const;

function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// Client-side export of already-fetched rows; the contract has no export endpoint.
export function exportAuditLogs(logs: AuditLog[], format: "csv" | "json") {
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  if (format === "json") return download(`kavach-audit-${stamp}.json`, JSON.stringify(logs, null, 2), "application/json");
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = logs.map((l) => [...COLUMNS.map((c) => esc(l[c])), esc(JSON.stringify(l.metadata))].join(","));
  download(`kavach-audit-${stamp}.csv`, [[...COLUMNS, "metadata"].join(","), ...rows].join("\n"), "text/csv");
}
