import { authorizeApi } from "@/lib/api/authorize";
import { isDemoUser } from "@/lib/auth/demo";
import { expenseSchema } from "@/lib/finance/validation";
import { createClient } from "@/lib/supabase/server";

async function save(request: Request, update: boolean) { const auth = await authorizeApi(update ? "finance.update" : "finance.create"); if ("error" in auth) return auth.error; const parsed = expenseSchema.safeParse(await request.json().catch(() => null)); if (!parsed.success) return Response.json({ error: "Invalid expense", issues: parsed.error.flatten() }, { status: 422 }); if (isDemoUser(auth.user)) return Response.json({ id: parsed.data.id || crypto.randomUUID(), demo: true }, { status: update ? 200 : 201 }); const supabase = await createClient(); if (!supabase) return Response.json({ error: "Service unavailable" }, { status: 503 }); const { id, ...payload } = parsed.data; const { data, error } = await supabase.rpc("save_finance_expense", { expense_id: update ? id : null, payload }); if (error) return Response.json({ error: error.message }, { status: 400 }); return Response.json({ id: data }, { status: update ? 200 : 201 }); }
export async function POST(request: Request) { return save(request, false); }
export async function PATCH(request: Request) { return save(request, true); }
