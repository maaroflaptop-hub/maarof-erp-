import Link from "next/link";
import { notFound } from "next/navigation";
import { ExpenseActions, ExpenseForm, ReceiptUpload } from "@/components/finance/finance-client";
import { FinanceNav } from "@/components/finance/finance-nav";
import { PageHeader } from "@/components/erp/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { isDemoUser } from "@/lib/auth/demo";
import { hasPermission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { demoExpenses, demoPayments, demoVendors } from "@/lib/demo/business";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils";

export default async function ExpenseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("finance.view");
  const { id } = await params;
  const demoMode = isDemoUser(user);
  const supabase = demoMode ? null : await createClient();
  const demoExpense = demoExpenses.find((item) => item.id === id);
  const [{ data: expense }, { data: receipts }, { data: events }, { data: allocations }, { data: vendors }] = demoMode ? [
    { data: demoExpense },
    { data: [{ id: "demo-receipt-1", file_name: "supplier-invoice-demo.pdf", file_size: 184320 }] },
    { data: [{ id: "demo-expense-event-1", event_type: "expense_created", created_at: new Date().toISOString() }] },
    { data: demoPayments.slice(0, 2).map((payment) => ({ id: `expense-allocation-${payment.id}`, allocated_amount: Math.round(payment.amount / 2), payments: payment })) },
    { data: demoVendors },
  ] : await Promise.all([
    supabase!.from("expenses").select("*,vendors(display_name,legal_name)").eq("id", id).single(),
    supabase!.from("expense_receipts").select("*").eq("expense_id", id).order("created_at", { ascending: false }),
    supabase!.from("finance_events").select("*").eq("entity_type", "expense").eq("entity_id", id).order("created_at", { ascending: false }),
    supabase!.from("payment_allocations").select("*,payments(payment_no,payment_date,status)").eq("expense_id", id).order("created_at", { ascending: false }),
    supabase!.from("vendors").select("id,display_name,legal_name").eq("status", "active").order("display_name"),
  ]);
  if (!expense) notFound();
  const value = expense as any;
  const canCreate = hasPermission(user.permissions, "finance.create");
  const canUpdate = hasPermission(user.permissions, "finance.update");
  const canApprove = hasPermission(user.permissions, "finance.approve");

  return <>
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <PageHeader eyebrow="Expense" title={value.expense_no} description={`${value.category} - ${value.expense_date}`} />
      <div className="mb-7"><ExpenseActions id={id} status={value.expense_status} canApprove={canApprove} /></div>
    </div>
    <FinanceNav />
    {value.expense_status === "draft" && canUpdate && <div className="mb-5"><ExpenseForm vendors={vendors || []} initial={value} /></div>}
    <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
      <Card className="p-5"><div className="flex items-center justify-between"><h2 className="font-display font-semibold">Overview</h2><Badge>{value.expense_status}</Badge></div><dl className="mt-5 grid grid-cols-2 gap-4 text-sm"><dt className="text-muted-foreground">Vendor</dt><dd className="text-right">{value.vendors?.display_name || value.vendors?.legal_name || "No vendor"}</dd><dt className="text-muted-foreground">Description</dt><dd className="text-right">{value.description}</dd><dt className="text-muted-foreground">Subtotal</dt><dd className="text-right">{formatMoney(Number(value.subtotal), value.currency_code)}</dd><dt className="text-muted-foreground">Tax</dt><dd className="text-right">{formatMoney(Number(value.tax_total), value.currency_code)}</dd><dt className="font-semibold">Grand total</dt><dd className="text-right font-bold">{formatMoney(Number(value.grand_total), value.currency_code)}</dd><dt className="font-semibold">Balance due</dt><dd className="text-right font-bold text-primary">{formatMoney(Number(value.balance_due), value.currency_code)}</dd></dl></Card>
      <Card className="p-5"><h2 className="font-display font-semibold">Receipts</h2>{canCreate && <div className="my-4"><ReceiptUpload expenseId={id} /></div>}<div className="space-y-2">{receipts?.map((receipt) => <Link target="_blank" href={`/api/finance/receipts/${receipt.id}`} key={receipt.id} className="block rounded-lg border p-3 text-xs font-semibold hover:bg-muted">{receipt.file_name}<span className="ml-2 text-muted-foreground">{Math.ceil(Number(receipt.file_size) / 1024)} KB</span></Link>)}</div></Card>
    </div>
    <div className="mt-5 grid gap-5 xl:grid-cols-2">
      <Card className="p-5"><h2 className="font-display font-semibold">Payment allocations</h2><div className="mt-4 space-y-3">{allocations?.map((item: any) => <div className="flex justify-between text-sm" key={item.id}><span>{item.payments?.payment_no} - {item.payments?.payment_date}</span><b>{formatMoney(Number(item.allocated_amount), value.currency_code)}</b></div>)}</div></Card>
      <Card className="p-5"><h2 className="font-display font-semibold">Audit log</h2><div className="mt-4 space-y-3">{events?.map((event) => <div key={event.id} className="flex gap-3 text-xs"><span className="mt-1 size-2 rounded-full bg-primary" /><span className="flex-1 capitalize">{event.event_type.replaceAll("_", " ")}</span><span className="text-muted-foreground">{new Date(event.created_at).toLocaleString()}</span></div>)}</div></Card>
    </div>
  </>;
}
