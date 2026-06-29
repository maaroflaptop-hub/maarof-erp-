import { FinanceNav } from "@/components/finance/finance-nav";
import { PageHeader } from "@/components/erp/page-header";
import { SalesPagination } from "@/components/sales/sales-pagination";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { isDemoUser } from "@/lib/auth/demo";
import { requirePermission } from "@/lib/auth/session";
import { demoCustomers, demoPendingItems, demoUsers, demoVendors } from "@/lib/demo/business";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils";

type PendingFilters = {
  type?: string;
  customer?: string;
  vendor?: string;
  status?: string;
  due_from?: string;
  due_to?: string;
  currency?: string;
  bucket?: string;
  salesperson?: string;
  page?: string;
};

export default async function PendingPage({ searchParams }: { searchParams: Promise<PendingFilters> }) {
  const user = await requirePermission("finance.view");
  const params = await searchParams;
  const page = Math.max(1, Number(params.page || 1));
  const pageSize = 25;
  const demoMode = isDemoUser(user);
  const supabase = demoMode ? null : await createClient();
  let rows: any[] = [];
  let count = 0;
  let customers: any[] = [];
  let vendors: any[] = [];
  let salespeople: any[] = [];

  if (demoMode) {
    rows = demoPendingItems.filter((row) =>
      (!params.type || row.item_type === params.type) &&
      (!params.customer || (row.item_type === "receivable" && row.party_id === params.customer)) &&
      (!params.vendor || (row.item_type === "payable" && row.vendor_id === params.vendor)) &&
      (!params.status || row.status === params.status) &&
      (!params.currency || row.currency_code === params.currency) &&
      (!params.bucket || row.ageing_bucket === params.bucket) &&
      (!params.salesperson || row.assigned_sales_user_id === params.salesperson) &&
      (!params.due_from || String(row.due_date || "") >= params.due_from) &&
      (!params.due_to || String(row.due_date || "") <= params.due_to)
    );
    count = rows.length; customers = demoCustomers; vendors = demoVendors; salespeople = demoUsers;
  } else {
    let query = supabase!.from("finance_pending_items").select("*", { count: "exact" });

    if (params.type) query = query.eq("item_type", params.type);
    if (params.customer) query = query.eq("item_type", "receivable").eq("party_id", params.customer);
    if (params.vendor) query = query.eq("item_type", "payable").eq("vendor_id", params.vendor);
    if (params.status) query = query.eq("status", params.status);
    if (params.currency) query = query.eq("currency_code", params.currency);
    if (params.bucket) query = query.eq("ageing_bucket", params.bucket);
    if (params.salesperson) query = query.eq("assigned_sales_user_id", params.salesperson);
    if (params.due_from) query = query.gte("due_date", params.due_from);
    if (params.due_to) query = query.lte("due_date", params.due_to);

    const [pendingResult, customerResult, vendorResult, salespeopleResult] = await Promise.all([
      query.order("due_date").range((page - 1) * pageSize, page * pageSize - 1),
      supabase!.from("customers").select("id,display_name,legal_name").order("display_name").limit(250),
      supabase!.from("vendors").select("id,display_name,legal_name").order("display_name").limit(250),
      supabase!.from("profiles").select("id,full_name").eq("is_active", true).order("full_name").limit(250),
    ]);
    rows = pendingResult.data || []; count = pendingResult.count || 0; customers = customerResult.data || []; vendors = vendorResult.data || []; salespeople = salespeopleResult.data || [];
  }

  const control = "h-10 rounded-lg border bg-background px-3 text-sm";
  return <>
    <PageHeader eyebrow="Finance" title="Pending payments" description="Unified receivable and payable ageing with live outstanding balances." />
    <FinanceNav />
    <Card className="overflow-hidden">
      <form className="grid gap-3 border-b p-4 sm:grid-cols-2 xl:grid-cols-5">
        <select name="type" defaultValue={params.type || ""} className={control}><option value="">Receivables & payables</option><option value="receivable">Receivables</option><option value="payable">Payables</option></select>
        <select name="customer" defaultValue={params.customer || ""} className={control}><option value="">All customers</option>{customers.map((item) => <option key={item.id} value={item.id}>{item.display_name || item.legal_name}</option>)}</select>
        <select name="vendor" defaultValue={params.vendor || ""} className={control}><option value="">All vendors</option>{vendors.map((item) => <option key={item.id} value={item.id}>{item.display_name || item.legal_name}</option>)}</select>
        <select name="status" defaultValue={params.status || ""} className={control}><option value="">All statuses</option>{["issued", "partially_paid", "overdue", "unpaid"].map((item) => <option key={item}>{item}</option>)}</select>
        <select name="currency" defaultValue={params.currency || ""} className={control}><option value="">All currencies</option>{["QAR", "USD", "EUR", "GBP"].map((item) => <option key={item}>{item}</option>)}</select>
        <select name="bucket" defaultValue={params.bucket || ""} className={control}><option value="">All ageing</option>{["current", "1-30", "31-60", "61-90", "90+"].map((item) => <option key={item}>{item}</option>)}</select>
        <select name="salesperson" defaultValue={params.salesperson || ""} className={control}><option value="">All salespeople</option>{salespeople.map((item) => <option key={item.id} value={item.id}>{item.full_name}</option>)}</select>
        <input type="date" aria-label="Due date from" title="Due date from" name="due_from" defaultValue={params.due_from || ""} className={control} />
        <input type="date" aria-label="Due date to" title="Due date to" name="due_to" defaultValue={params.due_to || ""} className={control} />
        <button className="rounded-lg bg-secondary px-4 text-xs font-semibold">Filter</button>
      </form>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-muted/50 text-xs"><tr><th className="px-5 py-3">Document</th><th className="px-5 py-3">Customer / vendor</th><th className="px-5 py-3">Due date</th><th className="px-5 py-3">Outstanding</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Ageing</th></tr></thead><tbody className="divide-y">{rows.length ? rows.map((row) => <tr key={`${row.item_type}-${row.id}`}><td className="px-5 py-4 font-semibold">{row.document_no}<p className="text-xs capitalize text-muted-foreground">{row.item_type}</p></td><td className="px-5 py-4">{row.party_name}</td><td className="px-5 py-4">{row.due_date || "No due date"}</td><td className="px-5 py-4 font-semibold">{formatMoney(Number(row.balance_due), row.currency_code)}</td><td className="px-5 py-4"><Badge variant={row.status === "overdue" ? "danger" : row.status === "partially_paid" ? "warning" : "default"}>{row.status}</Badge></td><td className="px-5 py-4"><Badge variant={row.ageing_bucket === "90+" ? "danger" : "neutral"}>{row.ageing_bucket}</Badge></td></tr>) : <tr><td colSpan={6} className="px-5 py-12 text-center text-muted-foreground">No pending balances.</td></tr>}</tbody></table></div>
    </Card>
    <SalesPagination page={page} count={count} params={params} />
  </>;
}
