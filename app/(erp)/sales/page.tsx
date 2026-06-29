import Link from "next/link";
import { ArrowRight, BriefcaseBusiness, FileClock, ShoppingCart, Target, UsersRound, WalletCards } from "lucide-react";
import { PageHeader } from "@/components/erp/page-header";
import { EmployeeWorkspace } from "@/components/sales/employee-workspace";
import { SalesNav } from "@/components/sales/sales-nav";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { isDemoUser } from "@/lib/auth/demo";
import { requirePermission } from "@/lib/auth/session";
import { getDemoCalendarData } from "@/lib/sales/demo-calendar";
import { getDemoPerformanceData } from "@/lib/sales/demo-performance";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils";

function monthStart() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

const empty = { count: 0, data: [] as any[] };

export default async function SalesPage() {
  const user = await requirePermission("sales.view");
  const dateFrom = monthStart();
  const dateTo = today();
  const demoMode = isDemoUser(user);
  const supabase = demoMode ? null : await createClient();
  const demoPerformance = getDemoPerformanceData(user.roles, dateFrom, dateTo);
  const demoCalendar = getDemoCalendarData(user.roles);

  const [performanceResult, calendarResult] = demoMode ? [{ data: demoPerformance }, { data: demoCalendar }] : await Promise.all([
    supabase!.rpc("sales_performance_dashboard", { date_from: dateFrom, date_to: dateTo }),
    supabase!.rpc("sales_calendar_dashboard", { date_from: dateFrom, date_to: dateTo }),
  ]);
  const performance = performanceResult.data || demoPerformance;
  const liveCalendar = calendarResult.data as any;
  const calendarIsEmpty = liveCalendar && !["people", "events", "leaveRequests", "leaveBalances", "projects", "attendance"].some((key) => Array.isArray(liveCalendar[key]) && liveCalendar[key].length > 0);
  const calendar = demoMode || calendarIsEmpty ? demoCalendar : liveCalendar || demoCalendar;

  const [customers, newLeads, qualified, quotes, accepted, orders, finance, shipping, recentQuotes, recentOrders, pipeline] = demoMode ? Array(11).fill(empty) : await Promise.all([
    supabase!.from("customers").select("id", { count: "exact", head: true }).eq("status", "active"),
    supabase!.from("leads").select("id", { count: "exact", head: true }).gte("created_at", dateFrom),
    supabase!.from("leads").select("estimated_value").eq("stage", "qualified"),
    supabase!.from("quotations").select("grand_total").in("status", ["draft", "sent"]),
    supabase!.from("quotations").select("grand_total").eq("status", "accepted"),
    supabase!.from("sales_orders").select("grand_total").in("status", ["confirmed", "partially_fulfilled", "fulfilled"]),
    supabase!.from("sales_orders").select("id", { count: "exact", head: true }).eq("finance_status", "ready"),
    supabase!.from("sales_orders").select("id", { count: "exact", head: true }).in("shipping_status", ["ready", "processing", "partially_shipped"]),
    supabase!.from("quotations").select("id,quotation_no,status,grand_total,currency_code,quotation_date,customer_snapshot").order("created_at", { ascending: false }).limit(5),
    supabase!.from("sales_orders").select("id,sales_order_no,status,grand_total,currency_code,order_date,customer_snapshot").order("created_at", { ascending: false }).limit(5),
    supabase!.from("leads").select("stage,estimated_value"),
  ]);

  const sum = (rows: any[] | null | undefined, key = "grand_total") => (rows || []).reduce((total, row) => total + Number(row[key] || 0), 0);
  const demoSummary = performance.summary || {};
  const cards = demoMode ? [
    ["Active customers", performance.team?.length || 0, UsersRound],
    ["New leads this month", Number(demoSummary.leads || 0), Target],
    ["Qualified pipeline", formatMoney(Number(demoSummary.pipelineValue || 0)), WalletCards],
    ["Quotes awaiting action", performance.pendingActions?.sentQuotes || 0, FileClock],
    ["Quotation pipeline", formatMoney(Number(demoSummary.quoteValue || 0)), BriefcaseBusiness],
    ["Accepted value", formatMoney(Number(demoSummary.orderValue || 0)), BriefcaseBusiness],
    ["Confirmed orders", formatMoney(Number(demoSummary.orderValue || 0)), ShoppingCart],
    ["Finance / Shipping queues", `${performance.pendingActions?.financeReady || 0} / ${performance.pendingActions?.shippingReady || 0}`, FileClock],
  ] as const : [
    ["Active customers", customers.count || 0, UsersRound],
    ["New leads this month", newLeads.count || 0, Target],
    ["Qualified pipeline", formatMoney(sum(qualified.data, "estimated_value")), WalletCards],
    ["Quotes awaiting action", quotes.data?.length || 0, FileClock],
    ["Quotation pipeline", formatMoney(sum(quotes.data)), BriefcaseBusiness],
    ["Accepted value", formatMoney(sum(accepted.data)), BriefcaseBusiness],
    ["Confirmed orders", formatMoney(sum(orders.data)), ShoppingCart],
    ["Finance / Shipping queues", `${finance.count || 0} / ${shipping.count || 0}`, FileClock],
  ] as const;
  const stages = demoMode ? performance.pipeline : ["new", "contacted", "qualified", "proposal", "won", "lost"].map((stage) => ({ stage, count: pipeline.data?.filter((item: any) => item.stage === stage).length || 0, value: sum(pipeline.data?.filter((item: any) => item.stage === stage) || [], "estimated_value") }));
  const max = Math.max(1, ...stages.map((item: any) => Number(item.value || 0)));

  return <>
    <PageHeader eyebrow="Sales" title="Commercial command center" description="Individual workspace, customers, pipeline, quotations, orders, and handoffs for Sales only." />
    <SalesNav />
    <EmployeeWorkspace performance={performance} calendar={calendar} userName={user.fullName} />
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{cards.map(([title, value, Icon]) => <Card className="p-5" key={title}><div className="flex items-center justify-between"><div><p className="text-xs font-semibold text-muted-foreground">{title}</p><p className="mt-2 font-display text-2xl font-bold">{value}</p></div><span className="grid size-10 place-items-center rounded-xl bg-secondary text-primary"><Icon className="size-5" /></span></div></Card>)}</div>
    <div className="mt-5 grid gap-5 xl:grid-cols-[1fr_1fr]">
      <Card className="p-5"><h2 className="font-display font-semibold">Lead pipeline by stage</h2><div className="mt-5 space-y-4">{stages.map((item: any) => <div key={item.stage}><div className="mb-1.5 flex justify-between text-xs"><span className="font-semibold capitalize">{item.stage} ({item.count})</span><span className="text-muted-foreground">{formatMoney(Number(item.value || 0))}</span></div><div className="h-2 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(item.count ? 5 : 0, Number(item.value || 0) / max * 100)}%` }} /></div></div>)}</div></Card>
      <div className="space-y-5">
        <Recent title="Recent quotations" href="/sales/quotations" rows={demoMode ? performance.recentQuotes.slice(0, 5) : recentQuotes.data || []} idKey="quotation_no" dateKey="quotation_date" />
        <Recent title="Recent sales orders" href="/sales/orders" rows={demoMode ? performance.recentOrders.slice(0, 5) : recentOrders.data || []} idKey="sales_order_no" dateKey="order_date" />
      </div>
    </div>
  </>;
}

function Recent({ title, href, rows, idKey, dateKey }: { title: string; href: string; rows: any[]; idKey: string; dateKey: string }) {
  return <Card className="overflow-hidden"><div className="flex items-center justify-between border-b px-5 py-3"><h2 className="font-display text-sm font-semibold">{title}</h2><Link href={href} className="flex items-center gap-1 text-xs font-semibold text-primary">View all<ArrowRight className="size-3" /></Link></div><div className="divide-y">{rows.length ? rows.map((row) => <Link key={row.id} href={`${href}/${row.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-muted/30"><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{row[idKey]}</p><p className="truncate text-xs text-muted-foreground">{row.customer_snapshot?.display_name || row.customer_snapshot?.legal_name || "Prospect"} - {row[dateKey]}</p></div><Badge>{row.status}</Badge><span className="text-xs font-semibold">{formatMoney(Number(row.grand_total), row.currency_code)}</span></Link>) : <p className="p-6 text-center text-xs text-muted-foreground">No records yet.</p>}</div></Card>;
}
