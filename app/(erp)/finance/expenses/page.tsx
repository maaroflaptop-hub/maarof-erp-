import Link from "next/link";
import { ExpenseForm } from "@/components/finance/finance-client";
import { FinanceNav } from "@/components/finance/finance-nav";
import { PageHeader } from "@/components/erp/page-header";
import { SalesPagination } from "@/components/sales/sales-pagination";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { isDemoUser } from "@/lib/auth/demo";
import { hasPermission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { demoExpenses, demoVendors } from "@/lib/demo/business";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils";

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ status?: string; payment?: string; category?: string; page?: string }> }) {
  const user = await requirePermission("finance.view");
  const params = await searchParams;
  const page = Math.max(1, Number(params.page || 1));
  const pageSize = 25;
  const demoMode = isDemoUser(user);
  const supabase = demoMode ? null : await createClient();
  let rows: any[] = [];
  let count = 0;
  let vendors: any[] = [];
  if (demoMode) {
    rows = demoExpenses.filter((row) => (!params.status || row.expense_status === params.status) && (!params.payment || row.payment_status === params.payment) && (!params.category || row.category.toLowerCase().includes(params.category.toLowerCase())));
    count = rows.length; vendors = demoVendors;
  } else {
    let query = supabase!.from("expenses").select("*,vendors(display_name,legal_name)", { count: "exact" });
    if (params.status) query = query.eq("expense_status", params.status);
    if (params.payment) query = query.eq("payment_status", params.payment);
    if (params.category) query = query.eq("category", params.category);
    const [expenseResult, vendorResult] = await Promise.all([query.order("expense_date", { ascending: false }).range((page - 1) * pageSize, page * pageSize - 1), supabase!.from("vendors").select("id,display_name,legal_name").eq("status", "active").order("display_name")]);
    rows = expenseResult.data || []; count = expenseResult.count || 0; vendors = vendorResult.data || [];
  }
  return <><PageHeader eyebrow="Finance" title="Expenses" description="Draft, approve, post, pay, and audit vendor or non-vendor costs." /><FinanceNav />{hasPermission(user.permissions, "finance.create") && <div className="mb-5"><ExpenseForm vendors={vendors} /></div>}<Card className="overflow-hidden"><form className="grid gap-3 border-b p-4 md:grid-cols-[180px_180px_1fr_auto]"><select name="status" defaultValue={params.status || ""} className="h-10 rounded-lg border bg-background px-3 text-sm"><option value="">All workflow statuses</option>{["draft", "approved", "posted", "void"].map((item) => <option key={item}>{item}</option>)}</select><select name="payment" defaultValue={params.payment || ""} className="h-10 rounded-lg border bg-background px-3 text-sm"><option value="">All payment statuses</option>{["unpaid", "partially_paid", "paid", "void"].map((item) => <option key={item}>{item}</option>)}</select><input name="category" defaultValue={params.category} placeholder="Category" className="h-10 rounded-lg border bg-background px-3 text-sm" /><button className="rounded-lg bg-secondary px-4 text-xs font-semibold">Filter</button></form><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-muted/50 text-xs"><tr><th className="px-5 py-3">Expense</th><th className="px-5 py-3">Vendor / category</th><th className="px-5 py-3">Total</th><th className="px-5 py-3">Balance</th><th className="px-5 py-3">Workflow</th><th className="px-5 py-3">Payment</th></tr></thead><tbody className="divide-y">{rows.length ? rows.map((row: any) => <tr key={row.id}><td className="px-5 py-4"><Link href={`/finance/expenses/${row.id}`} className="font-semibold hover:text-primary">{row.expense_no}</Link><p className="text-xs text-muted-foreground">{row.expense_date} - due {row.due_date || "n/a"}</p></td><td className="px-5 py-4">{row.vendors?.display_name || row.vendors?.legal_name || "No vendor"}<p className="text-xs text-muted-foreground">{row.category}</p></td><td className="px-5 py-4 font-semibold">{formatMoney(Number(row.grand_total), row.currency_code)}</td><td className="px-5 py-4">{formatMoney(Number(row.balance_due), row.currency_code)}</td><td className="px-5 py-4"><Badge>{row.expense_status}</Badge></td><td className="px-5 py-4"><Badge variant={row.payment_status === "paid" ? "success" : row.payment_status === "partially_paid" ? "warning" : "default"}>{row.payment_status}</Badge></td></tr>) : <tr><td colSpan={6} className="px-5 py-12 text-center text-muted-foreground">No expenses found.</td></tr>}</tbody></table></div></Card><SalesPagination page={page} count={count} params={params} /></>;
}
