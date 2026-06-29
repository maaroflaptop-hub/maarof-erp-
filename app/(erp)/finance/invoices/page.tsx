import Link from "next/link";
import { Plus } from "lucide-react";
import { FinanceNav } from "@/components/finance/finance-nav";
import { PageHeader } from "@/components/erp/page-header";
import { SalesPagination } from "@/components/sales/sales-pagination";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { isDemoUser } from "@/lib/auth/demo";
import { hasPermission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { demoCustomers, demoInvoices } from "@/lib/demo/business";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils";

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ search?: string; status?: string; customer?: string; page?: string }> }) {
  const user = await requirePermission("finance.view");
  const params = await searchParams;
  const page = Math.max(1, Number(params.page || 1));
  const pageSize = 25;
  const demoMode = isDemoUser(user);
  const supabase = demoMode ? null : await createClient();
  if (demoMode) {
    const rows = demoInvoices.filter((row) => (!params.status || row.status === params.status) && (!params.customer || row.customer_id === params.customer) && (!params.search || row.invoice_no.toLowerCase().includes(params.search.toLowerCase())));
    return <><div className="flex items-end justify-between gap-4"><PageHeader eyebrow="Finance" title="Invoices" description={`${rows.length} tenant-scoped invoices and balances.`} />{hasPermission(user.permissions, "finance.create") && <Link href="/finance/invoices/new" className={`${buttonVariants()} mb-7`}><Plus />Create from order</Link>}</div><FinanceNav /><Card className="overflow-hidden"><form className="grid gap-3 border-b p-4 md:grid-cols-[1fr_180px_220px_auto]"><input className="h-10 rounded-lg border bg-background px-3 text-sm" name="search" placeholder="Invoice number" defaultValue={params.search} /><select className="h-10 rounded-lg border bg-background px-3 text-sm" name="status" defaultValue={params.status || ""}><option value="">All statuses</option>{["draft", "issued", "partially_paid", "paid", "overdue", "void", "cancelled"].map((status) => <option key={status}>{status}</option>)}</select><select className="h-10 rounded-lg border bg-background px-3 text-sm" name="customer" defaultValue={params.customer || ""}><option value="">All customers</option>{demoCustomers.map((customer) => <option key={customer.id} value={customer.id}>{customer.display_name}</option>)}</select><button className="rounded-lg bg-secondary px-4 text-xs font-semibold">Filter</button></form><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-muted/50 text-xs"><tr><th className="px-5 py-3">Invoice</th><th className="px-5 py-3">Customer</th><th className="px-5 py-3">Total</th><th className="px-5 py-3">Paid</th><th className="px-5 py-3">Balance</th><th className="px-5 py-3">Status</th></tr></thead><tbody className="divide-y">{rows.map((row: any) => <tr key={row.id}><td className="px-5 py-4"><Link href={`/finance/invoices/${row.id}`} className="font-semibold hover:text-primary">{row.invoice_no}</Link><p className="text-xs text-muted-foreground">{row.invoice_date} - due {row.due_date || "on receipt"}</p></td><td className="px-5 py-4">{row.customer_snapshot?.display_name || row.customer_snapshot?.legal_name}</td><td className="px-5 py-4 font-semibold">{formatMoney(Number(row.grand_total), row.currency_code)}</td><td className="px-5 py-4">{formatMoney(Number(row.amount_paid), row.currency_code)}</td><td className="px-5 py-4 font-semibold">{formatMoney(Number(row.balance_due), row.currency_code)}</td><td className="px-5 py-4"><Badge variant={row.status === "paid" ? "success" : row.status === "overdue" ? "danger" : row.status === "partially_paid" ? "warning" : "default"}>{row.status}</Badge></td></tr>)}</tbody></table></div></Card><SalesPagination page={page} count={rows.length} params={params} /></>;
  }
  let query = supabase!.from("invoices").select("id,invoice_no,invoice_date,due_date,currency_code,grand_total,amount_paid,balance_due,status,customer_snapshot,sales_order_id", { count: "exact" });
  if (params.search) query = query.ilike("invoice_no", `%${params.search}%`);
  if (params.status) query = query.eq("status", params.status);
  if (params.customer) query = query.eq("customer_id", params.customer);
  const [{ data: rows, count }, { data: customers }] = await Promise.all([
    query.order("invoice_date", { ascending: false }).range((page - 1) * pageSize, page * pageSize - 1),
    supabase!.from("customers").select("id,display_name").eq("status", "active").order("display_name"),
  ]);

  return <>
    <div className="flex items-end justify-between gap-4">
      <PageHeader eyebrow="Finance" title="Invoices" description={`${count || 0} tenant-scoped invoices and balances.`} />
      {hasPermission(user.permissions, "finance.create") && <Link href="/finance/invoices/new" className={`${buttonVariants()} mb-7`}><Plus />Create from order</Link>}
    </div>
    <FinanceNav />
    <Card className="overflow-hidden">
      <form className="grid gap-3 border-b p-4 md:grid-cols-[1fr_180px_220px_auto]">
        <input className="h-10 rounded-lg border bg-background px-3 text-sm" name="search" placeholder="Invoice number" defaultValue={params.search} />
        <select className="h-10 rounded-lg border bg-background px-3 text-sm" name="status" defaultValue={params.status || ""}><option value="">All statuses</option>{["draft", "issued", "partially_paid", "paid", "overdue", "void", "cancelled"].map((status) => <option key={status}>{status}</option>)}</select>
        <select className="h-10 rounded-lg border bg-background px-3 text-sm" name="customer" defaultValue={params.customer || ""}><option value="">All customers</option>{customers?.map((customer) => <option key={customer.id} value={customer.id}>{customer.display_name}</option>)}</select>
        <button className="rounded-lg bg-secondary px-4 text-xs font-semibold">Filter</button>
      </form>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-muted/50 text-xs"><tr><th className="px-5 py-3">Invoice</th><th className="px-5 py-3">Customer</th><th className="px-5 py-3">Total</th><th className="px-5 py-3">Paid</th><th className="px-5 py-3">Balance</th><th className="px-5 py-3">Status</th></tr></thead><tbody className="divide-y">{rows?.length ? rows.map((row: any) => <tr key={row.id}><td className="px-5 py-4"><Link href={`/finance/invoices/${row.id}`} className="font-semibold hover:text-primary">{row.invoice_no}</Link><p className="text-xs text-muted-foreground">{row.invoice_date} - due {row.due_date || "on receipt"}</p></td><td className="px-5 py-4">{row.customer_snapshot?.display_name || row.customer_snapshot?.legal_name}</td><td className="px-5 py-4 font-semibold">{formatMoney(Number(row.grand_total), row.currency_code)}</td><td className="px-5 py-4">{formatMoney(Number(row.amount_paid), row.currency_code)}</td><td className="px-5 py-4 font-semibold">{formatMoney(Number(row.balance_due), row.currency_code)}</td><td className="px-5 py-4"><Badge variant={row.status === "paid" ? "success" : row.status === "overdue" ? "danger" : row.status === "partially_paid" ? "warning" : "default"}>{row.status}</Badge></td></tr>) : <tr><td colSpan={6} className="px-5 py-12 text-center text-muted-foreground">No invoices found.</td></tr>}</tbody></table></div>
    </Card>
    <SalesPagination page={page} count={count || 0} params={params} />
  </>;
}
