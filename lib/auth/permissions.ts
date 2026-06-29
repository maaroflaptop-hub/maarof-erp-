export const MODULES = ["dashboard", "hr", "finance", "sales", "shipping", "reports", "settings", "admin", "performance", "calendar", "reminders"] as const;
export type Module = (typeof MODULES)[number];
export type Action = "view" | "create" | "update" | "delete" | "approve" | "export" | "manage" | "assign";
export type Permission = `${Module}.${Action}` | "*";

export const ROLE_PERMISSIONS: Record<string, Permission[]> = {
  super_admin: ["*"],
  admin: ["dashboard.view", "hr.manage", "finance.manage", "sales.manage", "shipping.manage", "reports.manage", "settings.manage", "admin.manage", "performance.manage", "performance.export", "calendar.manage", "calendar.assign", "reminders.manage"],
  finance_hod: ["dashboard.view", "finance.manage", "finance.approve", "finance.export", "sales.view", "reports.view", "reports.export"],
  finance_manager: ["dashboard.view", "finance.view", "finance.create", "finance.update", "finance.approve", "finance.export", "sales.view", "reports.view", "reports.export"],
  finance_representative: ["dashboard.view", "finance.view", "finance.create", "finance.update", "finance.export", "sales.view"],
  finance_employee: ["dashboard.view", "finance.view"],
  sales_manager: ["dashboard.view", "sales.manage", "performance.manage", "performance.export", "calendar.view", "calendar.create", "calendar.update", "calendar.assign", "calendar.approve"],
  sales_hod: ["dashboard.view", "sales.manage", "performance.view", "performance.manage", "performance.export", "calendar.view", "calendar.create", "calendar.update", "calendar.assign", "calendar.approve", "reminders.view"],
  sales_representative: ["dashboard.view", "sales.view", "sales.create", "sales.update", "sales.export", "performance.view", "performance.export", "calendar.view", "calendar.create", "calendar.update"],
  hr_manager: ["dashboard.view", "hr.manage", "reports.view", "reports.export"],
  manager: ["dashboard.view", "hr.view", "hr.create", "hr.approve", "hr.export", "calendar.view", "calendar.create", "calendar.update", "calendar.assign"],
  operations: ["dashboard.view", "sales.view", "shipping.manage", "reports.view"],
  employee: ["dashboard.view", "hr.view", "hr.create", "calendar.view", "calendar.create", "calendar.update"],
  auditor: ["dashboard.view", "hr.view", "finance.view", "sales.view", "shipping.view", "reports.view", "reports.export", "admin.view"],
};

export function hasPermission(permissions: readonly string[], required: Permission) {
  if (permissions.includes("*") || permissions.includes(required)) return true;
  const [module] = required.split(".");
  return permissions.includes(`${module}.manage`);
}

export function permissionsForRoles(roles: string[]) {
  return [...new Set(roles.flatMap((role) => ROLE_PERMISSIONS[role] ?? []))];
}

export function canManageAccessUsers(user: { roles: readonly string[] }) {
  return user.roles.includes("admin") || user.roles.includes("super_admin");
}

export function canViewQuotationCosting(permissions: readonly string[]) {
  return hasPermission(permissions, "sales.manage") || hasPermission(permissions, "finance.view") || hasPermission(permissions, "sales.approve") || hasPermission(permissions, "finance.approve");
}

export function canSubmitQuotationCosting(permissions: readonly string[]) {
  return hasPermission(permissions, "sales.create") || hasPermission(permissions, "sales.update") || hasPermission(permissions, "sales.manage");
}

export function canReviewQuotationCosting(permissions: readonly string[]) {
  return hasPermission(permissions, "sales.approve") || hasPermission(permissions, "sales.manage") || hasPermission(permissions, "finance.approve");
}

export function canUseLeaveWorkspace(permissions: readonly string[]) {
  return hasPermission(permissions, "hr.view") || hasPermission(permissions, "calendar.view") || hasPermission(permissions, "sales.view") || hasPermission(permissions, "sales.manage");
}

export function canApproveLeaveForRole(user: { roles: readonly string[] }, applicantRole?: string | null) {
  if (user.roles.includes("super_admin") || user.roles.includes("admin") || user.roles.includes("hr_manager")) return true;
  if (user.roles.includes("sales_hod")) return applicantRole === "sales_manager";
  if (user.roles.includes("sales_manager")) return applicantRole === "sales_employee" || applicantRole === "sales_representative";
  return false;
}
