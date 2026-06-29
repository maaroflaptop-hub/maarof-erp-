import { z } from "zod";
import { authorizeApi } from "@/lib/api/authorize";
import { isDemoUser } from "@/lib/auth/demo";
import { expenseStatusSchema } from "@/lib/finance/validation";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) { const auth = await authorizeApi("finance.approve"); if ("error" in auth) return auth.error; const rawId = (await context.params).id; const body = expenseStatusSchema.safeParse(await request.json().catch(() => null)); if (!body.success) return Response.json({ error: "Invalid expense action" }, { status: 422 }); if (isDemoUser(auth.user)) return Response.json({ id: rawId, status: body.data.status, demo: true }); const id = z.string().uuid().safeParse(rawId); if (!id.success) return Response.json({ error: "Invalid expense action" }, { status: 422 }); const supabase = await createClient(); if (!supabase) return Response.json({ error: "Service unavailable" }, { status: 503 }); const { data, error } = await supabase.rpc("transition_finance_expense", { expense_id: id.data, target_status: body.data.status, event_note: body.data.notes || null }); if (error) return Response.json({ error: error.message }, { status: 400 }); return Response.json(data); }
