import { authorizeApi } from "@/lib/api/authorize";
import { isDemoUser } from "@/lib/auth/demo";
import { invoiceFromOrderSchema } from "@/lib/finance/validation";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) { const auth = await authorizeApi("finance.create"); if ("error" in auth) return auth.error; const parsed = invoiceFromOrderSchema.safeParse(await request.json().catch(() => null)); if (!parsed.success) return Response.json({ error: "Invalid invoice request", issues: parsed.error.flatten() }, { status: 422 }); if (isDemoUser(auth.user)) return Response.json({ id: "demo-invoice-1", demo: true }, { status: 201 }); const supabase = await createClient(); if (!supabase) return Response.json({ error: "Service unavailable" }, { status: 503 }); const { data, error } = await supabase.rpc("create_invoice_from_sales_order", { order_id: parsed.data.sales_order_id, invoice_on: parsed.data.invoice_date, due_on: parsed.data.due_date || null, memo: parsed.data.notes || null }); if (error) return Response.json({ error: error.message }, { status: 400 }); return Response.json({ id: data }, { status: 201 }); }
