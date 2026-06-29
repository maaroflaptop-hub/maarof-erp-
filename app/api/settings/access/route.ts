import { z } from "zod";
import { authorizeApi } from "@/lib/api/authorize";
import { isDemoUser } from "@/lib/auth/demo";
import { canManageAccessUsers } from "@/lib/auth/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const inviteSchema = z.object({
  action: z.literal("invite"),
  email: z.string().email(),
  full_name: z.string().trim().min(2),
  employee_id: z.string().uuid().optional().or(z.literal("")),
  role_id: z.string().uuid(),
});
const linkSchema = z.object({ action: z.literal("link_employee"), profile_id: z.string().uuid(), employee_id: z.string().uuid() });
const roleSchema = z.object({ action: z.enum(["assign_role", "remove_role"]), profile_id: z.string().uuid(), role_id: z.string().uuid() });
const accessSchema = z.discriminatedUnion("action", [inviteSchema, linkSchema, roleSchema]);

export async function POST(request: Request) {
  const auth = await authorizeApi("admin.manage");
  if ("error" in auth) return auth.error;
  if (!canManageAccessUsers(auth.user)) return Response.json({ error: "Only administrators and super admins can manage access control" }, { status: 403 });
  const parsed = accessSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid access request" }, { status: 422 });
  if (isDemoUser(auth.user)) return Response.json({ ok: true, id: `demo-${parsed.data.action}` });
  const supabase = await createClient();
  if (!supabase) return Response.json({ error: "Service unavailable" }, { status: 503 });
  const { data: companyId } = await supabase.rpc("current_company_id");
  if (!companyId) return Response.json({ error: "Company context unavailable" }, { status: 403 });

  if (parsed.data.action === "invite") {
    const blocked = await blockedSuperAdminChange(supabase, parsed.data.role_id, auth.user.roles);
    if (blocked) return blocked;
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return Response.json({ error: "SUPABASE_SERVICE_ROLE_KEY is required to send invites" }, { status: 400 });
    const admin = createAdminClient();
    const redirectTo = process.env.NEXT_PUBLIC_APP_URL ? `${process.env.NEXT_PUBLIC_APP_URL}/login` : undefined;
    const { data, error } = await admin.auth.admin.inviteUserByEmail(parsed.data.email, { redirectTo, data: { full_name: parsed.data.full_name } });
    if (error || !data.user) return Response.json({ error: error?.message || "Invite failed" }, { status: 400 });
    const profile = { id: data.user.id, company_id: companyId, full_name: parsed.data.full_name, job_title: "Sales team", is_active: true };
    const { error: profileError } = await supabase.from("profiles").upsert(profile, { onConflict: "id" });
    if (profileError) return Response.json({ error: profileError.message }, { status: 400 });
    if (parsed.data.employee_id) {
      const { error: employeeError } = await supabase.from("employees").update({ user_id: data.user.id, work_email: parsed.data.email }).eq("id", parsed.data.employee_id);
      if (employeeError) return Response.json({ error: employeeError.message }, { status: 400 });
    }
    const { error: roleError } = await supabase.from("user_roles").upsert({ company_id: companyId, user_id: data.user.id, role_id: parsed.data.role_id, assigned_by: auth.user.id });
    if (roleError) return Response.json({ error: roleError.message }, { status: 400 });
    return Response.json({ id: data.user.id });
  }

  if (parsed.data.action === "link_employee") {
    const { error } = await supabase.from("employees").update({ user_id: parsed.data.profile_id }).eq("id", parsed.data.employee_id);
    if (error) return Response.json({ error: error.message }, { status: 400 });
    return Response.json({ ok: true });
  }

  const blocked = await blockedSuperAdminChange(supabase, parsed.data.role_id, auth.user.roles);
  if (blocked) return blocked;
  if (parsed.data.action === "assign_role") {
    const { error } = await supabase.from("user_roles").upsert({ company_id: companyId, user_id: parsed.data.profile_id, role_id: parsed.data.role_id, assigned_by: auth.user.id });
    if (error) return Response.json({ error: error.message }, { status: 400 });
    return Response.json({ ok: true });
  }
  const { error } = await supabase.from("user_roles").delete().eq("company_id", companyId).eq("user_id", parsed.data.profile_id).eq("role_id", parsed.data.role_id);
  if (error) return Response.json({ error: error.message }, { status: 400 });
  return Response.json({ ok: true });
}

async function blockedSuperAdminChange(supabase: NonNullable<Awaited<ReturnType<typeof createClient>>>, roleId: string, actorRoles: string[]) {
  const { data: role, error } = await supabase.from("roles").select("name").eq("id", roleId).single();
  if (error) return Response.json({ error: error.message }, { status: 400 });
  if (role?.name === "super_admin" && !actorRoles.includes("super_admin")) {
    return Response.json({ error: "Only a super admin can change super admin access" }, { status: 403 });
  }
  return null;
}
