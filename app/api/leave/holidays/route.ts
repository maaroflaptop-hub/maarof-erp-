import { z } from "zod";
import { authorizeAny } from "@/lib/api/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({ holiday_date: z.string().date(), title: z.string().trim().min(2).max(160), is_paid: z.boolean().default(true) });

export async function GET() {
  const auth = await authorizeAny(["hr.view", "hr.manage", "admin.manage"]);
  if ("error" in auth) return auth.error;
  if (auth.user.id.startsWith("demo-")) return Response.json([]);
  const supabase = await createClient();
  if (!supabase) return Response.json([], { status: 200 });
  const { data, error } = await supabase.from("company_holidays").select("holiday_date,title,is_paid").order("holiday_date", { ascending: true });
  if (error) return Response.json({ error: error.message }, { status: 400 });
  return Response.json(data ?? []);
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthenticated" }, { status: 401 });
  if (!user.roles.includes("super_admin")) return Response.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid holiday." }, { status: 422 });
  if (user.id.startsWith("demo-")) return Response.json(parsed.data, { status: 201 });
  const supabase = await createClient();
  if (!supabase) return Response.json({ error: "Service unavailable" }, { status: 503 });
  const { data: companyId } = await supabase.rpc("current_company_id");
  const { data, error } = await supabase.from("company_holidays").upsert({ ...parsed.data, company_id: companyId, created_by: user.id }, { onConflict: "company_id,holiday_date,title" }).select("holiday_date,title,is_paid").single();
  if (error) return Response.json({ error: error.message }, { status: 400 });
  return Response.json(data, { status: 201 });
}
