import * as XLSX from "xlsx";
import { authorizeApi } from "@/lib/api/authorize";
import type { Permission } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

const exports = {
  employees: { permission: "hr.export", columns: ["employee_code", "full_name", "work_email", "employee_category", "joining_date", "status"] },
  leave_requests: { permission: "hr.export", columns: ["start_date", "end_date", "total_days", "status", "reason", "created_at"] },
  invoices: { permission: "finance.export", columns: ["invoice_number", "issue_date", "due_date", "currency", "subtotal", "tax_total", "total", "status"] },
  leads: { permission: "sales.export", columns: ["lead_code", "company_name", "contact_name", "stage", "estimated_value", "currency_code", "expected_close_date"] },
  shipments: { permission: "shipping.export", columns: ["shipment_number", "carrier", "tracking_number", "ship_date", "estimated_delivery", "status"] },
} as const;

export async function GET(_request: Request, context: { params: Promise<{ entity: string }> }) {
  const { entity } = await context.params;
  const config = exports[entity as keyof typeof exports];
  if (!config) return Response.json({ error: "Unsupported export" }, { status: 404 });
  const auth = await authorizeApi(config.permission as Permission);
  if ("error" in auth) return auth.error;
  const supabase = await createClient();
  if (!supabase) return Response.json({ error: "Service unavailable" }, { status: 503 });

  const { data, error } = await supabase.from(entity).select(config.columns.join(",")).limit(10_000);
  if (error) return Response.json({ error: "Export failed" }, { status: 400 });
  await supabase.rpc("log_export", { entity, details: { rows: data?.length ?? 0, format: "xlsx" } });
  return workbookResponse((data ?? []) as unknown as Record<string, unknown>[], entity);
}

function workbookResponse(rows: Record<string, unknown>[], entity: string) {
  const workbook = XLSX.utils.book_new();
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const columns = rows[0] ? Object.keys(rows[0]) : [];
  worksheet["!cols"] = columns.map((column) => ({ wch: Math.max(14, column.length + 2) }));
  XLSX.utils.book_append_sheet(workbook, worksheet, entity.slice(0, 31));
  const output = XLSX.write(workbook, { type: "array", bookType: "xlsx", compression: true }) as ArrayBuffer;
  return new Response(output, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="kaashify-${entity}-${new Date().toISOString().slice(0, 10)}.xlsx"`, "Cache-Control": "no-store" } });
}
