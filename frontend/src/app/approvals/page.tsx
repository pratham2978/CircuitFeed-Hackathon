import { Suspense } from "react";
import { ApprovalsView } from "@/components/approvals/approvals-view";

export default function ApprovalsPage() {
  return (
    <Suspense>
      <ApprovalsView />
    </Suspense>
  );
}
