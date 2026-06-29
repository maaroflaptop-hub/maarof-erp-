import { authorizeAny } from "@/lib/api/authorize";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const auth = await authorizeAny(["hr.approve", "hr.manage", "admin.manage"]);
  if ("error" in auth) return auth.error;
  if (auth.user.id.startsWith("demo-")) return Response.json([]);
  const month = new URL(request.url).searchParams.get("month");
  const supabase = await createClient();
  if (!supabase) return Response.json([], { status: 200 });
  let query = supabase.from("leave_applications").select("employee_id,employee_name,salary_impact_month,paid_days,half_pay_days,unpaid_days,salary_deduction_amount,status").eq("status", "approved");
  if (month) query = query.eq("salary_impact_month", month);
  const { data, error } = await query;
  if (error) return Response.json({ error: error.message }, { status: 400 });
  const rows = new Map<string, { employee_id: string; employee_name: string; month: string; paid_days: number; half_pay_days: number; unpaid_days: number; deduction: number }>();
  for (const item of data ?? []) {
    const key = `${item.employee_id}-${item.salary_impact_month}`;
    const current = rows.get(key) ?? { employee_id: item.employee_id, employee_name: item.employee_name, month: item.salary_impact_month, paid_days: 0, half_pay_days: 0, unpaid_days: 0, deduction: 0 };
    current.paid_days += Number(item.paid_days ?? 0);
    current.half_pay_days += Number(item.half_pay_days ?? 0);
    current.unpaid_days += Number(item.unpaid_days ?? 0);
    current.deduction += Number(item.salary_deduction_amount ?? 0);
    rows.set(key, current);
  }
  return Response.json([...rows.values()]);
}
