import { permissionsForRoles } from "./permissions";

export const DEMO_COOKIE = "kaashify-demo-role";

export const DEMO_ROLES = [
  { id: "super_admin", label: "Super Admin", email: "super.admin@demo.kaashify.com", fullName: "Amira Hassan", jobTitle: "Operations Director" },
  { id: "admin", label: "Administrator", email: "admin@demo.kaashify.com", fullName: "Nadia Rahman", jobTitle: "ERP Administrator" },
  { id: "sales_hod", label: "Sales HOD", email: "sales.hod@demo.kaashify.com", fullName: "Omar Khalid", jobTitle: "Head of Sales" },
  { id: "sales_manager", label: "Sales Manager", email: "sales.manager@demo.kaashify.com", fullName: "Maya Thomas", jobTitle: "Regional Sales Manager" },
  { id: "sales_representative", label: "Sales Employee", email: "sales.employee@demo.kaashify.com", fullName: "Ravi Menon", jobTitle: "Sales Employee" },
  { id: "finance_hod", label: "Finance HOD", email: "finance.hod@demo.kaashify.com", fullName: "Hana Ali", jobTitle: "Head of Finance" },
  { id: "finance_manager", label: "Finance Manager", email: "finance.manager@demo.kaashify.com", fullName: "Sara Patel", jobTitle: "Finance Operations Manager" },
  { id: "finance_representative", label: "Finance Rep", email: "finance.rep@demo.kaashify.com", fullName: "Joseph Lim", jobTitle: "Finance Representative" },
  { id: "finance_employee", label: "Finance Employee", email: "finance.employee@demo.kaashify.com", fullName: "Mariam Saleh", jobTitle: "Finance Assistant" },
  { id: "hr_manager", label: "HR Manager", email: "hr.manager@demo.kaashify.com", fullName: "Leena George", jobTitle: "HR Manager" },
  { id: "manager", label: "People Manager", email: "manager@demo.kaashify.com", fullName: "Faisal Noor", jobTitle: "Team Manager" },
  { id: "operations", label: "Operations", email: "operations@demo.kaashify.com", fullName: "Yusuf Ahmed", jobTitle: "Operations Lead" },
  { id: "employee", label: "Employee", email: "employee@demo.kaashify.com", fullName: "Priya Shah", jobTitle: "Sales Coordinator" },
  { id: "auditor", label: "Auditor", email: "auditor@demo.kaashify.com", fullName: "Daniel Brooks", jobTitle: "Internal Auditor" },
] as const;

export type DemoRoleId = (typeof DEMO_ROLES)[number]["id"];

export const DEMO_ROLE_IDS = DEMO_ROLES.map((role) => role.id);

export function isDemoLoginEnabled() {
  return process.env.NODE_ENV !== "production" ||
    process.env.NEXT_PUBLIC_DEMO_MODE === "true" ||
    process.env.NEXT_PUBLIC_ENABLE_DEMO_LOGINS === "true";
}

export function demoUserForRole(roleId: string | null | undefined) {
  const role = DEMO_ROLES.find((item) => item.id === roleId);
  if (!role) return null;
  return {
    id: `demo-${role.id}`,
    email: role.email,
    fullName: role.fullName,
    jobTitle: role.jobTitle,
    roles: [role.id],
    permissions: permissionsForRoles([role.id]),
  };
}

export function isDemoUser(user: { id: string }) {
  return user.id.startsWith("demo-");
}
