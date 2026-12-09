import { Badge, type BadgeTone } from "@/components/ui/badge";
import { humanize } from "@/lib/format";

const TONES: Record<string, BadgeTone> = {
  active: "success", verified: "success", approved: "success", accepted: "success", awarded: "success", issued: "success",
  success: "success", allowed: "success", agreed: "success", completed: "success", quoted: "info",
  sent: "info", negotiating: "info", submitted: "info", counter: "info", in_progress: "info", selected: "info", running: "info",
  pending: "warning", pending_approval: "warning", approval_required: "warning", expired: "warning", queued: "warning", draft: "neutral",
  rejected: "danger", revoked: "danger", blocked: "danger", denied: "danger", failure: "danger", failed: "danger", cancelled: "danger", reject: "danger",
  inactive: "neutral", unverified: "neutral", closed: "neutral", accept: "success",
};

export function StatusBadge({ status, label, testId }: { status: string; label?: string; testId?: string }) {
  const tone = TONES[status] ?? "neutral";
  return (
    <Badge tone={tone} data-testid={testId}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot[tone]}`} />
      {label ?? humanize(status)}
    </Badge>
  );
}

const dot: Record<BadgeTone, string> = {
  success: "bg-emerald-400", info: "bg-sky-400", warning: "bg-amber-400", danger: "bg-red-400", neutral: "bg-slate-400", violet: "bg-indigo-400",
};
