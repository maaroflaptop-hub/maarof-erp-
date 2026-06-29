import { z } from "zod";
import { authorizeAny } from "@/lib/api/authorize";
import { isDemoUser } from "@/lib/auth/demo";
import { canReviewQuotationCosting, canSubmitQuotationCosting } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({ action: z.enum(["submit", "approve", "reject"]), note: z.string().trim().max(1000).optional().nullable() });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAny(["sales.view", "sales.approve", "finance.view", "finance.approve"]);
  if ("error" in auth) return auth.error;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid costing action" }, { status: 422 });
  const canAct = parsed.data.action === "submit" ? canSubmitQuotationCosting(auth.user.permissions) : canReviewQuotationCosting(auth.user.permissions);
  if (!canAct) return Response.json({ error: "Forbidden" }, { status: 403 });
  if (isDemoUser(auth.user)) return Response.json({ ok: true, costing_status: parsed.data.action === "submit" ? "submitted" : parsed.data.action === "approve" ? "approved" : "rejected" });
  const { id } = await context.params;
  const supabase = await createClient();
  if (!supabase) return Response.json({ error: "Service unavailable" }, { status: 503 });
  const { data, error } = await supabase.rpc("transition_quotation_costing", { quote_id: id, costing_action: parsed.data.action, review_note: parsed.data.note || null });
  if (error) return Response.json({ error: error.message }, { status: 400 });
  return Response.json(data);
}
