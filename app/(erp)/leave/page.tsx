import { PageHeader } from "@/components/erp/page-header";
import { LeaveWorkspace } from "@/components/leave/leave-workspace";
import { requireUser } from "@/lib/auth/session";
import { canUseLeaveWorkspace, hasPermission } from "@/lib/auth/permissions";
import { redirect } from "next/navigation";

export default async function LeavePage() {
  const user = await requireUser();
  if (!canUseLeaveWorkspace(user.permissions)) redirect("/unauthorized");
  const canApprove = hasPermission(user.permissions, "hr.approve") || hasPermission(user.permissions, "hr.manage") || hasPermission(user.permissions, "admin.manage") || user.roles.includes("sales_hod") || user.roles.includes("sales_manager");
  const canAdmin = user.roles.includes("super_admin");
  const approvalRole = user.roles.includes("sales_hod") ? "sales_manager" : user.roles.includes("sales_manager") ? "sales_employee" : null;

  return (
    <>
      <PageHeader
        eyebrow="Leave"
        title="Leave calendar"
        description="Request leave, review approvals, and see month-end salary impact."
      />
      <LeaveWorkspace
        user={{
          id: user.id,
          fullName: user.fullName,
          employeeId: user.id,
          employeeCode: user.id.replace("demo-", "").toUpperCase(),
          jobTitle: user.jobTitle,
          roles: user.roles,
          canApprove,
          canAdmin,
          approvalRole
        }}
      />
    </>
  );
}
