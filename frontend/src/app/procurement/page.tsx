import { Suspense } from "react";
import { ProcurementView } from "@/components/procurement/procurement-view";

export default function ProcurementPage() {
  return (
    <Suspense>
      <ProcurementView />
    </Suspense>
  );
}
