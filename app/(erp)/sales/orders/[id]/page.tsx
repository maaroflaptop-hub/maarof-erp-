import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/erp/page-header";
import { HandoffControl, OrderActions } from "@/components/sales/sales-client";
import { SalesNav } from "@/components/sales/sales-nav";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { hasPermission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils";

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("sales.view");
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: order }, { data: events }] = await Promise.all([
    supabase!.from("sales_orders").select("*,sales_order_items(*),quotations(id,quotation_no),customers!sales_order_customer_company_fk(display_name,contact_person,email,phone)").eq("id", id).single(),
    supabase!.from("sales_order_events").select("*").eq("sales_order_id", id).order("created_at", { ascending: false }),
  ]);
  if (!order) notFound();
  const value = order as any;
  const financeManage = hasPermission(user.permissions, "finance.manage");
  const shippingManage = hasPermission(user.permissions, "shipping.manage");
  return <><div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><PageHeader eyebrow="Sales order" title={value.sales_order_no} description={`${value.customer_snapshot?.display_name || value.customer_snapshot?.legal_name} - ${value.order_date}`} /><div className="mb-7"><OrderActions id={id} status={value.status} canApprove={hasPermission(user.permissions, "sales.approve")} /></div></div><SalesNav />
    <div className="grid gap-5 xl:grid-cols-[1fr_360px]"><Card className="overflow-hidden"><div className="flex items-center justify-between border-b px-5 py-4"><h2 className="font-display font-semibold">Order lines</h2><Badge>{value.status}</Badge></div><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-muted/50 text-xs"><tr><th className="px-4 py-3">Item</th><th className="px-4 py-3">Qty</th><th className="px-4 py-3">Rate</th><th className="px-4 py-3">Tax</th><th className="px-4 py-3">Shipping</th><th className="px-4 py-3">Total</th></tr></thead><tbody className="divide-y">{value.sales_order_items?.map((line: any) => <tr key={line.id}><td className="px-4 py-4 font-medium">{line.description}<p className="text-xs text-muted-foreground">{line.unit}</p></td><td className="px-4 py-4">{line.quantity}</td><td className="px-4 py-4">{Number(line.unit_price).toFixed(2)}</td><td className="px-4 py-4">{Number(line.line_tax).toFixed(2)}</td><td className="px-4 py-4">{line.requires_shipping ? "Required" : "No"}</td><td className="px-4 py-4 font-semibold">{Number(line.line_total).toFixed(2)}</td></tr>)}</tbody></table></div></Card>
      <div className="space-y-5"><Card className="p-5"><h2 className="font-display font-semibold">Commercial summary</h2><dl className="mt-4 grid grid-cols-2 gap-y-3 text-sm"><dt className="text-muted-foreground">Subtotal</dt><dd className="text-right">{formatMoney(Number(value.subtotal), value.currency_code)}</dd><dt className="text-muted-foreground">Discount</dt><dd className="text-right">{formatMoney(Number(value.discount_total), value.currency_code)}</dd><dt className="text-muted-foreground">Tax</dt><dd className="text-right">{formatMoney(Number(value.tax_total), value.currency_code)}</dd><dt className="font-semibold">Grand total</dt><dd className="text-right font-bold text-primary">{formatMoney(Number(value.grand_total), value.currency_code)}</dd></dl>{value.quotations && <Link href={`/sales/quotations/${value.quotations.id}`} className="mt-4 block text-xs font-semibold text-primary">Linked quotation {value.quotations.quotation_no}</Link>}</Card>
        <Card className="p-5"><h2 className="font-display font-semibold">Finance handoff</h2><p className="my-3 text-xs text-muted-foreground">Ready since {value.finance_ready_at ? new Date(value.finance_ready_at).toLocaleString() : "confirmation pending"}</p>{financeManage ? <HandoffControl id={id} type="finance" status={value.finance_status} /> : <Badge variant={value.finance_status === "ready" ? "warning" : "default"}>{value.finance_status}</Badge>}</Card>
        <Card className="p-5"><h2 className="font-display font-semibold">Shipping handoff</h2><p className="my-3 text-xs text-muted-foreground">{value.shipping_status === "not_required" ? "This order contains no shippable lines." : `Delivery: ${JSON.stringify(value.shipping_address_snapshot)}`}</p>{shippingManage && value.shipping_status !== "not_required" ? <HandoffControl id={id} type="shipping" status={value.shipping_status} /> : <Badge variant={value.shipping_status === "ready" ? "warning" : "default"}>{value.shipping_status}</Badge>}</Card></div></div>
    <Card className="mt-5 p-5"><h2 className="font-display font-semibold">Activity and handoffs</h2><div className="mt-4 space-y-3">{events?.map((event) => <div className="flex gap-3 text-xs" key={event.id}><span className="mt-1 size-2 rounded-full bg-primary" /><span className="flex-1"><b className="capitalize">{event.event_type.replaceAll("_", " ")}</b>{event.notes ? ` - ${event.notes}` : ""}</span><span className="text-muted-foreground">{new Date(event.created_at).toLocaleString()}</span></div>)}</div></Card>
  </>;
}
