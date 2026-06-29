import { z } from "zod";
import { authorizeApi } from "@/lib/api/authorize";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) { const auth = await authorizeApi("finance.approve"); if ("error" in auth) return auth.error; const id = z.string().uuid().safeParse((await context.params).id); const body = z.object({ reason: z.string().max(1000).optional() }).safeParse(await request.json().catch(() => ({}))); if (!id.success || !body.success) return Response.json({ error: "Invalid request" }, { status: 422 }); const supabase = await createClient(); if (!supabase) return Response.json({ error: "Service unavailable" }, { status: 503 }); const { error } = await supabase.rpc("void_finance_payment", { payment_id: id.data, reason: body.data.reason || null }); if (error) return Response.json({ error: error.message }, { status: 400 }); return new Response(null, { status: 204 }); }
