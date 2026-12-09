const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });

export function formatMoney(amount: number | null | undefined, currency = "INR") {
  if (amount == null) return "—";
  if (currency === "INR") return inr.format(amount);
  return new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(amount);
}

export function formatDateTime(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false,
  });
}

export function formatDate(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export function timeAgo(iso: string) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  const abs = Math.abs(diff);
  const units: [number, string][] = [[86400, "d"], [3600, "h"], [60, "m"]];
  for (const [secs, label] of units) {
    if (abs >= secs) return diff >= 0 ? `${Math.floor(abs / secs)}${label} ago` : `in ${Math.floor(abs / secs)}${label}`;
  }
  return "just now";
}

export function shortId(id: string) {
  return id.length > 10 ? `${id.slice(0, 8)}…` : id;
}

export function humanize(value: string) {
  return value.replace(/[_.:-]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
