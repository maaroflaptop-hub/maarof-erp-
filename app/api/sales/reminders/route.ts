import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { isDemoUser } from "@/lib/auth/demo";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({ id: z.string().uuid() });

export async function PATCH(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthenticated" }, { status: 401 });
  if (!(hasPermission(user.permissions, "reminders.manage") || hasPermission(user.permissions, "hr.manage") || hasPermission(user.permissions, "admin.manage"))) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  if (isDemoUser(user)) return Response.json({ ok: true });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Validation failed" }, { status: 422 });
  const supabase = await createClient();
  if (!supabase) return Response.json({ error: "Service unavailable" }, { status: 503 });
  const { data, error } = await supabase.from("notification_outbox").update({ status: "pending", attempts: 0, last_error: null }).eq("id", parsed.data.id).select("id").single();
  if (error) return Response.json({ error: error.message }, { status: 400 });
  return Response.json(data);
}
