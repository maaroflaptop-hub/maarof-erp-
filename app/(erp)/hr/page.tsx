import { PageHeader } from "@/components/erp/page-header";
import { HrLeaveWorkspace } from "@/components/hr-leave-workspace";
import { requirePermission } from "@/lib/auth/session";

export default async function HrPage() {
  await requirePermission("hr.view");

  return (
    <>
      <PageHeader
        eyebrow="People & HR"
        title="HR leave operations"
        description="Annual planning, leave applications, approvals, handovers, clearances, and rejoin tracking."
      />
      <HrLeaveWorkspace />
    </>
  );
}
