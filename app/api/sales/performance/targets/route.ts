import { z } from "zod";
import { authorizeApi } from "@/lib/api/authorize";
import { createClient } from "@/lib/supabase/server";

const targetSchema = z.object({
  id: z.string().uuid().optional(),
  employee_id: z.string().uuid(),
  metric: z.enum(["confirmed_order_value", "quotation_value", "accepted_quote_value", "new_leads", "new_customers", "margin_amount"]),
  period_start: z.string().date(),
  period_end: z.string().date(),
  target_value: z.coerce.number().min(0),
});

export async function POST(request: Request) {
  const auth = await authorizeApi("performance.manage");
  if ("error" in auth) return auth.error;
  const parsed = targetSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid target" }, { status: 422 });
  const supabase = await createClient();
  if (!supabase) return Response.json({ error: "Service unavailable" }, { status: 503 });
  const { data: companyId } = await supabase.rpc("current_company_id");
  const values = { ...parsed.data, company_id: companyId, assigned_by: auth.user.id, status: "active" };
  const query = parsed.data.id
    ? supabase.from("sales_performance_targets").update(values).eq("id", parsed.data.id)
    : supabase.from("sales_performance_targets").upsert(values, { onConflict: "company_id,employee_id,period_start,period_end,metric" });
  const { data, error } = await query.select("id").single();
  if (error) return Response.json({ error: error.message }, { status: 400 });
  return Response.json(data);
}

export async function DELETE(request: Request) {
  const auth = await authorizeApi("performance.manage");
  if ("error" in auth) return auth.error;
  const id = z.string().uuid().safeParse(new URL(request.url).searchParams.get("id"));
  if (!id.success) return Response.json({ error: "Invalid target" }, { status: 422 });
  const supabase = await createClient();
  if (!supabase) return Response.json({ error: "Service unavailable" }, { status: 503 });
  const { error } = await supabase.from("sales_performance_targets").delete().eq("id", id.data);
  if (error) return Response.json({ error: error.message }, { status: 400 });
  return new Response(null, { status: 204 });
}
