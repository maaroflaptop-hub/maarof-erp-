import { authorizeApi } from "@/lib/api/authorize";
import { createClient } from "@/lib/supabase/server";

function csvCell(value: unknown) {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

export async function GET(request: Request) {
  const auth = await authorizeApi("performance.export");
  if ("error" in auth) return auth.error;
  const url = new URL(request.url);
  const dateFrom = url.searchParams.get("from") || new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);
  const dateTo = url.searchParams.get("to") || new Date().toISOString().slice(0, 10);
  const supabase = await createClient();
  if (!supabase) return Response.json({ error: "Service unavailable" }, { status: 503 });
  const { data, error } = await supabase.rpc("sales_performance_dashboard", { date_from: dateFrom, date_to: dateTo });
  if (error) return Response.json({ error: error.message }, { status: 400 });
  const team = Array.isArray((data as any)?.team) ? (data as any).team : [];
  const headers = ["Employee", "Department", "Leads", "Quote count", "Quote value", "Accepted quote value", "Order value", "Fulfilled value", "Target", "Achievement %"];
  if ((data as any)?.canViewMargin) headers.splice(8, 0, "Margin");
  const rows = team.map((member: any) => {
    const values = [
      member.fullName,
      member.departmentName,
      member.leadCount,
      member.quoteCount,
      member.quoteValue,
      member.acceptedQuoteValue,
      member.orderValue,
      member.fulfilledValue,
      member.targetValue,
      member.achievementPercent,
    ];
    if ((data as any)?.canViewMargin) values.splice(8, 0, member.marginAmount);
    return values.map(csvCell).join(",");
  });
  await supabase.rpc("log_export", { entity: "sales_performance", details: { rows: team.length, format: "csv", dateFrom, dateTo } });
  return new Response([headers.map(csvCell).join(","), ...rows].join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="sales-performance-${dateFrom}-to-${dateTo}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
