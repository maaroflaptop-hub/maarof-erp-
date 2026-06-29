import Link from "next/link";
import { Download } from "lucide-react";
import { PaymentForm } from "@/components/finance/finance-client";
import { FinanceNav } from "@/components/finance/finance-nav";
import { PageHeader } from "@/components/erp/page-header";
import { SalesPagination } from "@/components/sales/sales-pagination";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { isDemoUser } from "@/lib/auth/demo";
import { hasPermission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { demoCustomers, demoPayments, demoPendingItems, demoVendors } from "@/lib/demo/business";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils";

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ type?: string; method?: string; page?: string }> }) {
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
  let documents: any[] = [];
  if (demoMode) {
    rows = demoPayments.filter((row) => (!params.type || row.payment_type === params.type) && (!params.method || row.payment_method === params.method));
    count = rows.length; customers = demoCustomers; vendors = demoVendors; documents = demoPendingItems;
  } else {
    let query = supabase!.from("payments").select("*,customers(display_name),vendors(display_name,legal_name)", { count: "exact" });
    if (params.type) query = query.eq("payment_type", params.type);
    if (params.method) query = query.eq("payment_method", params.method);
    const [paymentResult, customerResult, vendorResult, documentResult] = await Promise.all([
      query.order("payment_date", { ascending: false }).range((page - 1) * pageSize, page * pageSize - 1),
      supabase!.from("customers").select("id,display_name").eq("status", "active").order("display_name"),
      supabase!.from("vendors").select("id,display_name,legal_name").eq("status", "active").order("display_name"),
      supabase!.from("finance_pending_items").select("*").order("due_date"),
    ]);
    rows = paymentResult.data || []; count = paymentResult.count || 0; customers = customerResult.data || []; vendors = vendorResult.data || []; documents = documentResult.data || [];
  }
  const canExport = hasPermission(user.permissions, "finance.export");
  return <><PageHeader eyebrow="Finance" title="Payments" description="Posted customer receipts, vendor payments, allocations, and soft voids." /><FinanceNav />{hasPermission(user.permissions, "finance.create") && <div className="mb-5"><PaymentForm customers={customers} vendors={vendors} documents={documents as any} /></div>}<Card className="overflow-hidden"><form className="grid gap-3 border-b p-4 md:grid-cols-[200px_200px_auto]"><select name="type" defaultValue={params.type || ""} className="h-10 rounded-lg border bg-background px-3 text-sm"><option value="">All types</option><option>customer_receipt</option><option>vendor_payment</option><option>refund</option><option>adjustment</option></select><select name="method" defaultValue={params.method || ""} className="h-10 rounded-lg border bg-background px-3 text-sm"><option value="">All methods</option>{["cash", "bank_transfer", "card", "cheque", "online", "other"].map((item) => <option key={item}>{item}</option>)}</select><button className="rounded-lg bg-secondary px-4 text-xs font-semibold">Filter</button></form><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-muted/50 text-xs"><tr><th className="px-5 py-3">Payment</th><th className="px-5 py-3">Party</th><th className="px-5 py-3">Type / method</th><th className="px-5 py-3">Amount</th><th className="px-5 py-3">Status</th><th className="px-5 py-3"></th></tr></thead><tbody className="divide-y">{rows.length ? rows.map((row: any) => <tr key={row.id}><td className="px-5 py-4 font-semibold">{row.payment_no}<p className="text-xs text-muted-foreground">{row.payment_date} - {row.reference_no || "No reference"}</p></td><td className="px-5 py-4">{row.customers?.display_name || row.vendors?.display_name || row.vendors?.legal_name}</td><td className="px-5 py-4 capitalize">{row.payment_type.replaceAll("_", " ")}<p className="text-xs text-muted-foreground">{row.payment_method.replaceAll("_", " ")}</p></td><td className="px-5 py-4 font-semibold">{formatMoney(Number(row.amount), row.currency_code)}</td><td className="px-5 py-4"><Badge variant={row.status === "posted" ? "success" : "danger"}>{row.status}</Badge></td><td className="px-5 py-4">{canExport && row.payment_type === "customer_receipt" && row.status === "posted" && <Link target="_blank" href={`/api/documents/payment-receipt/${row.id}`} className={buttonVariants({ size: "sm", variant: "outline" })}><Download />Receipt</Link>}</td></tr>) : <tr><td colSpan={6} className="px-5 py-12 text-center text-muted-foreground">No payments found.</td></tr>}</tbody></table></div></Card><SalesPagination page={page} count={count} params={params} /></>;
}
