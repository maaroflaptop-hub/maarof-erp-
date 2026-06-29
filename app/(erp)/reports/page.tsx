import { FileChartColumn } from "lucide-react";
import { EmptyModule } from "@/components/erp/empty-module";
import { requirePermission } from "@/lib/auth/session";

export default async function ReportsPage() {
  await requirePermission("reports.view");
  return <EmptyModule name="Reports" title="One trusted view of the business" description="Cross-functional intelligence will live here." icon={FileChartColumn} planned={["Executive dashboards", "Saved reports", "Scheduled delivery", "PDF & Excel exports"]} />;
}
