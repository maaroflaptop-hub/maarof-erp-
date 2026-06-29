import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DEMO_COOKIE, demoUserForRole, isDemoLoginEnabled } from "@/lib/auth/demo";
import { createClient } from "@/lib/supabase/server";
import { hasPermission, type Permission } from "./permissions";

export type AppUser = {
  id: string;
  email: string;
  fullName: string;
  jobTitle: string;
  roles: string[];
  permissions: string[];
};

export const getCurrentUser = cache(async (): Promise<AppUser | null> => {
  if (isDemoLoginEnabled()) {
    const cookieStore = await cookies();
    const demoUser = demoUserForRole(cookieStore.get(DEMO_COOKIE)?.value);
    if (demoUser) return demoUser;
  }

  const supabase = await createClient();
  if (!supabase) return null;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: profile }, { data: assignments }, { data: grantedPermissions }] = await Promise.all([
    supabase.from("profiles").select("full_name, job_title").eq("id", user.id).single(),
    supabase.from("user_roles").select("roles(name)").eq("user_id", user.id),
    supabase.rpc("my_permissions"),
  ]);
  const roles = (assignments ?? []).map((item: unknown) => {
    const record = item as { roles: { name: string } | { name: string }[] | null };
    return Array.isArray(record.roles) ? record.roles[0]?.name : record.roles?.name;
  }).filter((role): role is string => Boolean(role));

  return {
    id: user.id,
    email: user.email ?? "",
    fullName: profile?.full_name ?? user.user_metadata.full_name ?? "Team member",
    jobTitle: profile?.job_title ?? "MedTech team",
    roles,
    permissions: (grantedPermissions ?? []).map((item: unknown) => typeof item === "string" ? item : (item as { code: string }).code),
  };
});

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requirePermission(permission: Permission) {
  const user = await requireUser();
  if (!hasPermission(user.permissions, permission)) redirect("/unauthorized");
  return user;
}
