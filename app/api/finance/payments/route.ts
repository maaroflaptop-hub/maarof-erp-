import { authorizeApi } from "@/lib/api/authorize";
import { isDemoUser } from "@/lib/auth/demo";
import { paymentSchema } from "@/lib/finance/validation";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) { const auth = await authorizeApi("finance.create"); if ("error" in auth) return auth.error; const parsed = paymentSchema.safeParse(await request.json().catch(() => null)); if (!parsed.success) return Response.json({ error: "Invalid payment", issues: parsed.error.flatten() }, { status: 422 }); if (isDemoUser(auth.user)) return Response.json({ id: crypto.randomUUID(), demo: true }, { status: 201 }); const { allocations, ...payload } = parsed.data; const supabase = await createClient(); if (!supabase) return Response.json({ error: "Service unavailable" }, { status: 503 }); const { data, error } = await supabase.rpc("post_finance_payment", { payload, allocations }); if (error) return Response.json({ error: error.message }, { status: 400 }); return Response.json({ id: data }, { status: 201 }); }
