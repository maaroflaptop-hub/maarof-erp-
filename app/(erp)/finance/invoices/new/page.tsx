import { CreateInvoiceButton } from "@/components/finance/finance-client";
import { FinanceNav } from "@/components/finance/finance-nav";
import { PageHeader } from "@/components/erp/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { isDemoUser } from "@/lib/auth/demo";
import { requirePermission } from "@/lib/auth/session";
import { demoFinanceQueue } from "@/lib/demo/business";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils";

export default async function NewInvoicePage() { const user = await requirePermission("finance.create"); const demoMode = isDemoUser(user); const supabase = demoMode ? null : await createClient(); const orders = demoMode ? demoFinanceQueue : (await supabase!.from("finance_sales_order_queue").select("*").order("finance_ready_at")).data || []; return <><PageHeader eyebrow="Finance" title="Create invoice from sales order" description="Confirmed orders flow here automatically; commercial lines and totals are copied server-side." /><FinanceNav /><Card className="overflow-hidden"><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-muted/50 text-xs"><tr><th className="px-5 py-3">Order</th><th className="px-5 py-3">Customer</th><th className="px-5 py-3">Order date</th><th className="px-5 py-3">Total</th><th className="px-5 py-3">Finance</th><th className="px-5 py-3"></th></tr></thead><tbody className="divide-y">{orders.length ? orders.map((order: any) => <tr key={order.id}><td className="px-5 py-4 font-semibold">{order.sales_order_no}</td><td className="px-5 py-4">{order.customer_snapshot?.display_name || order.customer_snapshot?.legal_name}</td><td className="px-5 py-4">{order.order_date}</td><td className="px-5 py-4 font-semibold">{formatMoney(Number(order.grand_total), order.currency_code)}</td><td className="px-5 py-4"><Badge variant="warning">{order.finance_status}</Badge></td><td className="px-5 py-4 text-right"><CreateInvoiceButton orderId={order.id} /></td></tr>) : <tr><td colSpan={6} className="px-5 py-12 text-center text-muted-foreground">No confirmed orders are waiting for an invoice.</td></tr>}</tbody></table></div></Card></>; }
