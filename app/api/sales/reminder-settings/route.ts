import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { isDemoUser } from "@/lib/auth/demo";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({
  reminder_offsets_minutes: z.array(z.coerce.number().int().min(5).max(43200)).min(1).max(5),
  meetings_enabled: z.coerce.boolean(),
  work_enabled: z.coerce.boolean(),
  leave_enabled: z.coerce.boolean(),
});

function canManage(user: { permissions: string[] }) {
  return hasPermission(user.permissions, "reminders.manage") || hasPermission(user.permissions, "hr.manage") || hasPermission(user.permissions, "admin.manage");
}

export async function PATCH(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthenticated" }, { status: 401 });
  if (!canManage(user)) return Response.json({ error: "Forbidden" }, { status: 403 });
  if (isDemoUser(user)) return Response.json({ ok: true });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Validation failed", issues: parsed.error.flatten() }, { status: 422 });

  const supabase = await createClient();
  if (!supabase) return Response.json({ error: "Service unavailable" }, { status: 503 });
  const { data: companyId } = await supabase.rpc("current_company_id");
  if (!companyId) return Response.json({ error: "Company not found" }, { status: 403 });

  const { data, error } = await supabase.from("company_reminder_settings").upsert({
    ...parsed.data,
    company_id: companyId,
    updated_by: user.id,
  }, { onConflict: "company_id" }).select("*").single();
  if (error) return Response.json({ error: error.message }, { status: 400 });
  return Response.json(data);
}
