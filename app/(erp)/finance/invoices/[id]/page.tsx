import Link from "next/link";
import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { InvoiceActions } from "@/components/finance/finance-client";
import { FinanceNav } from "@/components/finance/finance-nav";
import { PageHeader } from "@/components/erp/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { isDemoUser } from "@/lib/auth/demo";
import { hasPermission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { demoInvoices, demoPayments } from "@/lib/demo/business";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils";

export default async function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("finance.view");
  const { id } = await params;
  const demoMode = isDemoUser(user);
  const supabase = demoMode ? null : await createClient();
  const demoInvoice = demoInvoices.find((item) => item.id === id);
  const [{ data: invoice }, { data: allocations }, { data: events }] = demoMode ? [
    { data: demoInvoice },
    { data: demoPayments.slice(0, 2).map((payment) => ({ id: `allocation-${payment.id}`, allocated_amount: payment.amount, payments: payment })) },
    { data: [{ id: "demo-event-1", event_type: "invoice_created", notes: "Demo invoice generated", created_at: new Date().toISOString() }] },
  ] : await Promise.all([
    supabase!.from("invoices").select("*,invoice_items(*),sales_orders(id,sales_order_no)").eq("id", id).single(),
    supabase!.from("payment_allocations").select("*,payments(payment_no,payment_date,payment_method,status)").eq("invoice_id", id).order("created_at", { ascending: false }),
    supabase!.from("finance_events").select("*").eq("entity_type", "invoice").eq("entity_id", id).order("created_at", { ascending: false }),
  ]);
  if (!invoice) notFound();
  const value = invoice as any;
  const canExport = hasPermission(user.permissions, "finance.export");
  const canUpdate = hasPermission(user.permissions, "finance.update");
  const canApprove = hasPermission(user.permissions, "finance.approve");

  return <>
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <PageHeader eyebrow="Invoice" title={value.invoice_no} description={`${value.customer_snapshot?.display_name || value.customer_snapshot?.legal_name} - ${value.invoice_date}`} />
      <div className="mb-7 flex flex-wrap gap-2">
        {canExport && <Link href={`/api/documents/invoice/${id}`} target="_blank" className={buttonVariants({ variant: "outline", size: "sm" })}><Download />Download PDF</Link>}
        <InvoiceActions id={id} status={value.status} canUpdate={canUpdate} canApprove={canApprove} />
      </div>
    </div>
    <FinanceNav />
    <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b px-5 py-4"><h2 className="font-display font-semibold">Invoice lines</h2><Badge>{value.status}</Badge></div>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-muted/50 text-xs"><tr><th className="px-4 py-3">Item</th><th className="px-4 py-3">Qty</th><th className="px-4 py-3">Rate</th><th className="px-4 py-3">Discount</th><th className="px-4 py-3">Tax</th><th className="px-4 py-3">Total</th></tr></thead><tbody className="divide-y">{value.invoice_items?.map((line: any) => <tr key={line.id}><td className="px-4 py-4 font-medium">{line.description}<p className="text-xs text-muted-foreground">{line.unit}</p></td><td className="px-4 py-4">{line.quantity}</td><td className="px-4 py-4">{Number(line.unit_price).toFixed(2)}</td><td className="px-4 py-4">{Number(line.discount_value).toFixed(2)}</td><td className="px-4 py-4">{Number(line.line_tax).toFixed(2)}</td><td className="px-4 py-4 font-semibold">{Number(line.line_total).toFixed(2)}</td></tr>)}</tbody></table></div>
      </Card>
      <div className="space-y-5">
        <Card className="p-5"><h2 className="font-display font-semibold">Balance summary</h2><dl className="mt-4 grid grid-cols-2 gap-y-3 text-sm"><dt className="text-muted-foreground">Subtotal</dt><dd className="text-right">{formatMoney(Number(value.subtotal), value.currency_code)}</dd><dt className="text-muted-foreground">Discount</dt><dd className="text-right">{formatMoney(Number(value.discount_total), value.currency_code)}</dd><dt className="text-muted-foreground">Tax</dt><dd className="text-right">{formatMoney(Number(value.tax_total), value.currency_code)}</dd><dt className="font-semibold">Grand total</dt><dd className="text-right font-bold">{formatMoney(Number(value.grand_total), value.currency_code)}</dd><dt className="text-muted-foreground">Paid</dt><dd className="text-right">{formatMoney(Number(value.amount_paid), value.currency_code)}</dd><dt className="font-semibold">Balance due</dt><dd className="text-right font-bold text-primary">{formatMoney(Number(value.balance_due), value.currency_code)}</dd></dl>{value.sales_orders && <Link href={`/sales/orders/${value.sales_orders.id}`} className="mt-4 block text-xs font-semibold text-primary">Linked order {value.sales_orders.sales_order_no}</Link>}</Card>
        <Card className="p-5"><h2 className="font-display font-semibold">Customer and terms</h2><p className="mt-3 text-sm">{value.customer_snapshot?.legal_name}</p><p className="mt-1 text-xs text-muted-foreground">Due {value.due_date || "on receipt"} - {value.payment_terms ?? 0} day terms</p></Card>
      </div>
    </div>
    <div className="mt-5 grid gap-5 xl:grid-cols-2">
      <Card className="p-5"><h2 className="font-display font-semibold">Payments and allocations</h2><div className="mt-4 space-y-3">{allocations?.length ? allocations.map((item: any) => <div className="flex justify-between text-sm" key={item.id}><span>{item.payments?.payment_no} - {item.payments?.payment_date}</span><b>{formatMoney(Number(item.allocated_amount), value.currency_code)}</b></div>) : <p className="text-xs text-muted-foreground">No allocations.</p>}</div></Card>
      <Card className="p-5"><h2 className="font-display font-semibold">Activity</h2><div className="mt-4 space-y-3">{events?.map((event) => <div className="flex gap-3 text-xs" key={event.id}><span className="mt-1 size-2 rounded-full bg-primary" /><span className="flex-1 capitalize">{event.event_type.replaceAll("_", " ")} {event.notes ? `- ${event.notes}` : ""}</span><span className="text-muted-foreground">{new Date(event.created_at).toLocaleString()}</span></div>)}</div></Card>
    </div>
  </>;
}
