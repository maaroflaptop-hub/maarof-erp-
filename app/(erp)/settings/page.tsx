import { Settings, ShieldCheck } from "lucide-react";
import { AccessManager } from "@/components/settings/access-client";
import { ReminderAdmin } from "@/components/settings/reminder-admin";
import { PageHeader } from "@/components/erp/page-header";
import { EmptyModule } from "@/components/erp/empty-module";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { DEMO_ROLES, isDemoUser } from "@/lib/auth/demo";
import { canManageAccessUsers } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export default async function SettingsPage() {
  const user = await requirePermission("settings.view");
  if (!canManageAccessUsers(user)) {
    return <EmptyModule name="Settings" title="Shape Kaashify around your team" description="Workspace configuration is available to administrators." icon={Settings} planned={["Organization profile", "Localization", "Notifications", "Integrations"]} />;
  }
  if (isDemoUser(user)) return <DemoAccessAdministration canGrantSuperAdmin={user.roles.includes("super_admin")} />;

  const supabase = await createClient();
  const [{ data: profiles }, { data: userRoles }, { data: employees }, { data: roles }, { data: audit }, { data: calendarAdmin }] = await Promise.all([
    supabase!.from("profiles").select("id,full_name,job_title,is_active").eq("is_active", true).order("full_name"),
    supabase!.from("user_roles").select("user_id,roles(id,name,display_name)"),
    supabase!.from("employees").select("id,full_name,work_email,user_id,status,departments(name)").order("full_name"),
    supabase!.from("roles").select("id,name,display_name").or("is_system.eq.true,company_id.not.is.null").order("display_name"),
    supabase!.from("audit_logs").select("action,entity_type,created_at").in("entity_type", ["user_roles", "profiles", "employees"]).order("created_at", { ascending: false }).limit(8),
    supabase!.rpc("sales_calendar_dashboard"),
  ]);
  const roleMap = new Map<string, any[]>();
  for (const item of userRoles || []) {
    const role = Array.isArray((item as any).roles) ? (item as any).roles[0] : (item as any).roles;
    if (!role) continue;
    roleMap.set((item as any).user_id, [...(roleMap.get((item as any).user_id) || []), role]);
  }
  const linkedProfiles = new Set((employees || []).filter((employee: any) => employee.user_id).map((employee: any) => employee.user_id));

  return (
    <>
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <PageHeader eyebrow="Settings" title="Access administration" description="Invite company-email users, link employees, and assign RBAC roles." />
        <div className="mb-7 flex flex-wrap gap-2">
          <Badge variant="success"><ShieldCheck className="mr-1 size-3" />Admin access</Badge>
          <Badge variant="neutral">{profiles?.length || 0} profiles</Badge>
          <Badge variant="neutral">{linkedProfiles.size} linked employees</Badge>
        </div>
      </div>

      <div className="mb-5 grid gap-4 md:grid-cols-3">
        <Card className="p-4"><p className="text-xs font-semibold text-muted-foreground">Profiles</p><p className="mt-2 font-display text-2xl font-bold">{profiles?.length || 0}</p></Card>
        <Card className="p-4"><p className="text-xs font-semibold text-muted-foreground">Employees linked to login</p><p className="mt-2 font-display text-2xl font-bold">{linkedProfiles.size}</p></Card>
        <Card className="p-4"><p className="text-xs font-semibold text-muted-foreground">Roles available</p><p className="mt-2 font-display text-2xl font-bold">{roles?.length || 0}</p></Card>
      </div>

      <AccessManager
        profiles={(profiles || []).map((profile: any) => ({ id: profile.id, full_name: profile.full_name, job_title: profile.job_title, roles: roleMap.get(profile.id) || [] }))}
        employees={(employees || []).map((employee: any) => ({ id: employee.id, full_name: employee.full_name, work_email: employee.work_email, user_id: employee.user_id, status: employee.status, department: employee.departments?.name || null }))}
        roles={(roles || []).filter((role: any) => role.name !== "super_admin" || user.roles.includes("super_admin"))}
      />

      <ReminderAdmin settings={(calendarAdmin as any)?.reminderSettings || {}} outbox={(calendarAdmin as any)?.outbox || []} />

      <Card className="mt-5 overflow-hidden">
        <div className="border-b px-5 py-4"><h2 className="font-display font-semibold">Recent access activity</h2></div>
        <div className="divide-y">
          {audit?.length ? audit.map((entry: any, index) => <div key={index} className="flex justify-between gap-4 px-5 py-3 text-sm"><span className="capitalize">{entry.action} {entry.entity_type.replaceAll("_", " ")}</span><span className="text-xs text-muted-foreground">{new Date(entry.created_at).toLocaleString()}</span></div>) : <p className="p-6 text-center text-sm text-muted-foreground">No access activity yet.</p>}
        </div>
      </Card>
    </>
  );
}

function DemoAccessAdministration({ canGrantSuperAdmin }: { canGrantSuperAdmin: boolean }) {
  const demoRoleRecords = DEMO_ROLES.map((role, index) => ({
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    name: role.id,
    display_name: role.label,
  })).filter((role) => role.name !== "super_admin" || canGrantSuperAdmin);
  const demoProfiles = DEMO_ROLES.map((role, index) => ({
    id: `10000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    full_name: role.fullName,
    job_title: role.jobTitle,
    roles: demoRoleRecords.filter((item) => item.name === role.id),
  }));
  const demoEmployees = DEMO_ROLES.map((role, index) => ({
    id: `20000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    full_name: role.fullName,
    work_email: role.email,
    user_id: `10000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    department: role.id.split("_")[0].replace("super", "Administration"),
    status: "active",
  }));

  return (
    <>
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <PageHeader eyebrow="Settings" title="Access administration" description="Demo view of company-email users, employee links, and RBAC roles." />
        <div className="mb-7 flex flex-wrap gap-2">
          <Badge variant="success"><ShieldCheck className="mr-1 size-3" />Demo admin access</Badge>
          <Badge variant="neutral">{DEMO_ROLES.length} roles</Badge>
          <Badge variant="neutral">Local demo changes</Badge>
        </div>
      </div>

      <div className="mb-5 grid gap-4 md:grid-cols-3">
        <Card className="p-4"><p className="text-xs font-semibold text-muted-foreground">Demo profiles</p><p className="mt-2 font-display text-2xl font-bold">{DEMO_ROLES.length}</p></Card>
        <Card className="p-4"><p className="text-xs font-semibold text-muted-foreground">Employees linked to login</p><p className="mt-2 font-display text-2xl font-bold">{DEMO_ROLES.length}</p></Card>
        <Card className="p-4"><p className="text-xs font-semibold text-muted-foreground">Roles available</p><p className="mt-2 font-display text-2xl font-bold">{DEMO_ROLES.length}</p></Card>
      </div>

      <AccessManager profiles={demoProfiles} employees={demoEmployees} roles={demoRoleRecords} />
    </>
  );
}
