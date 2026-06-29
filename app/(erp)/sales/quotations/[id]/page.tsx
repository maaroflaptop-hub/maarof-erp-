import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, FilePenLine, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/erp/page-header";
import { CostingActions, QuotationActions } from "@/components/sales/sales-client";
import { SalesNav } from "@/components/sales/sales-nav";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { canReviewQuotationCosting, canSubmitQuotationCosting, canViewQuotationCosting, hasPermission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils";

const publicLineColumns = "id,catalog_item_id,line_no,item_snapshot,description,unit,quantity,unit_price,discount_type,discount_value,tax_rate,line_subtotal,line_tax,line_total,created_at,updated_at";

export default async function QuotationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("sales.view");
  const { id } = await params;
  const supabase = await createClient();
  const canEstimate = canViewQuotationCosting(user.permissions);
  const [{ data: quote }, { data: estimation }, { data: audit }] = await Promise.all([
    supabase!.from("quotations").select(`*,quotation_items(${publicLineColumns}),customers(display_name,contact_person,email)`).eq("id", id).single(),
    canEstimate ? supabase!.rpc("quotation_estimation", { quote_id: id }) : Promise.resolve({ data: [] }),
    supabase!.from("audit_logs").select("action,created_at,actor_id").eq("entity_type", "quotations").eq("entity_id", id).order("created_at", { ascending: false }).limit(20),
  ]);
  if (!quote) notFound();
  const value = quote as any;
  const net = Number(value.subtotal) - Number(value.discount_total);
  const cost = (estimation || []).reduce((sum: number, line: any) => sum + Number(line.estimated_line_cost || 0), 0);
  const profit = net - cost;
  const costingStatus = value.costing_status || "draft";
  return <>
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><PageHeader eyebrow="Quotation" title={value.quotation_no} description={`${value.customer_snapshot?.display_name || value.customer_snapshot?.company_name || "Prospect"} - ${value.quotation_date}`} /><div className="mb-7 flex flex-wrap gap-2"><a href={`/api/sales/quotations/${id}/pdf`} target="_blank" className={buttonVariants({ variant: "outline" })}><Download />Quotation PDF</a>{canEstimate && <a href={`/api/sales/quotations/${id}/estimation-pdf`} target="_blank" className={buttonVariants({ variant: "outline" })}><ShieldCheck />Estimation PDF</a>}{["draft", "rejected"].includes(value.status) && <Link href={`/sales/quotations/new?id=${id}`} className={buttonVariants({ variant: "outline" })}><FilePenLine />Edit</Link>}</div></div>
    <SalesNav />
    <Card className="mb-5 p-5"><div className="flex flex-wrap items-center justify-between gap-4"><div><Badge variant={value.status === "accepted" || value.status === "converted" ? "success" : "default"}>{value.status}</Badge><p className="mt-3 text-sm text-muted-foreground">Valid until {value.valid_until || "not specified"} - {value.payment_terms} day terms</p>{canEstimate && costingStatus !== "approved" && <p className="mt-2 text-xs font-semibold text-amber-700 dark:text-amber-300">Costing is {costingStatus}; sending is allowed with warning.</p>}</div><QuotationActions id={id} status={value.status} canApprove={hasPermission(user.permissions, "sales.approve")} convertedOrderId={value.converted_sales_order_id} costingStatus={costingStatus} /></div></Card>
    <div className="grid gap-5 xl:grid-cols-[1fr_340px]"><Card className="overflow-hidden"><div className="border-b px-5 py-4"><h2 className="font-display font-semibold">Line items</h2></div><table className="w-full text-left text-sm"><thead className="bg-muted/50 text-xs text-muted-foreground"><tr><th className="px-4 py-3">Description</th><th className="px-4 py-3">Qty</th><th className="px-4 py-3">Rate</th><th className="px-4 py-3">Tax</th><th className="px-4 py-3">Total</th></tr></thead><tbody className="divide-y">{value.quotation_items?.map((line: any) => <tr key={line.id}><td className="px-4 py-4 font-medium">{line.description}<p className="text-xs text-muted-foreground">{line.unit}</p></td><td className="px-4 py-4">{line.quantity}</td><td className="px-4 py-4">{Number(line.unit_price).toFixed(2)}</td><td className="px-4 py-4">{Number(line.line_tax).toFixed(2)}</td><td className="px-4 py-4 font-semibold">{Number(line.line_total).toFixed(2)}</td></tr>)}</tbody></table></Card><Card className="h-fit p-5"><h2 className="font-display font-semibold">Totals</h2><dl className="mt-4 grid grid-cols-2 gap-y-3 text-sm"><dt className="text-muted-foreground">Subtotal</dt><dd className="text-right">{formatMoney(Number(value.subtotal), value.currency_code)}</dd><dt className="text-muted-foreground">Discount</dt><dd className="text-right">{formatMoney(Number(value.discount_total), value.currency_code)}</dd><dt className="text-muted-foreground">Tax</dt><dd className="text-right">{formatMoney(Number(value.tax_total), value.currency_code)}</dd><dt className="font-semibold">Grand total</dt><dd className="text-right text-lg font-bold text-primary">{formatMoney(Number(value.grand_total), value.currency_code)}</dd></dl></Card></div>
    {canEstimate && <Card className="mt-5 overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4"><div><h2 className="font-display font-semibold">Costing sheet</h2><p className="text-xs text-muted-foreground">Restricted commercial margin analysis</p>{value.costing_review_note && <p className="mt-2 text-xs text-muted-foreground">Review note: {value.costing_review_note}</p>}</div><div className="flex flex-wrap items-center gap-2"><Badge variant={costingStatus === "approved" ? "success" : costingStatus === "rejected" ? "danger" : costingStatus === "submitted" ? "warning" : "neutral"}>{costingStatus}</Badge><Badge variant="warning">Confidential</Badge><CostingActions id={id} status={costingStatus} canSubmit={canSubmitQuotationCosting(user.permissions)} canReview={canReviewQuotationCosting(user.permissions)} /></div></div><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-muted/50 text-xs"><tr><th className="px-4 py-3">Item</th><th className="px-4 py-3">Qty</th><th className="px-4 py-3">Selling</th><th className="px-4 py-3">Unit cost</th><th className="px-4 py-3">Total cost</th><th className="px-4 py-3">Margin</th><th className="px-4 py-3">Margin %</th></tr></thead><tbody>{(estimation || []).map((line: any) => <tr key={line.line_no}><td className="px-4 py-3">{line.description}</td><td className="px-4 py-3">{line.quantity}</td><td className="px-4 py-3">{line.unit_price}</td><td className="px-4 py-3">{line.estimated_unit_cost || 0}</td><td className="px-4 py-3">{line.estimated_line_cost || 0}</td><td className="px-4 py-3">{line.margin_amount || 0}</td><td className="px-4 py-3">{Number(line.margin_percent || 0).toFixed(1)}%</td></tr>)}</tbody></table></div><div className="grid gap-3 border-t p-5 sm:grid-cols-3"><Metric title="Total estimated cost" value={formatMoney(cost, value.currency_code)} /><Metric title="Expected gross profit" value={formatMoney(profit, value.currency_code)} /><Metric title="Overall gross margin" value={`${net ? (profit / net * 100).toFixed(2) : "0.00"}%`} /></div></Card>}
    <Card className="mt-5 p-5"><h2 className="font-display font-semibold">Activity</h2><div className="mt-4 space-y-3">{audit?.length ? audit.map((entry, index) => <div className="flex gap-3 text-xs" key={index}><span className="mt-1 size-2 rounded-full bg-primary" /><span className="flex-1"><b className="capitalize">{entry.action}</b> quotation</span><span className="text-muted-foreground">{new Date(entry.created_at).toLocaleString()}</span></div>) : <p className="text-sm text-muted-foreground">No activity available.</p>}</div></Card>
  </>;
}

function Metric({ title, value }: { title: string; value: string }) { return <div className="rounded-xl bg-muted/50 p-4"><p className="text-xs text-muted-foreground">{title}</p><p className="mt-1 font-display text-lg font-bold">{value}</p></div>; }
