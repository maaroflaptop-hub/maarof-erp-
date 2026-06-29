import Link from "next/link";
import { ArrowRight, BadgeDollarSign, FileClock, ReceiptText, TrendingUp, WalletCards } from "lucide-react";
import { FinanceNav } from "@/components/finance/finance-nav";
import { PageHeader } from "@/components/erp/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { isDemoUser } from "@/lib/auth/demo";
import { hasPermission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { demoExpenses, demoFinanceQueue, demoFinanceSummary, demoInvoices, demoPayments, demoTrend } from "@/lib/demo/business";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils";

function range(value?: string, customFrom?: string, customTo?: string) { const now = new Date(); const end = now.toISOString().slice(0, 10); const valid = /^\d{4}-\d{2}-\d{2}$/; if (value === "custom" && customFrom && customTo && valid.test(customFrom) && valid.test(customTo) && customFrom <= customTo) return [customFrom, customTo]; if (value === "year") return [`${now.getUTCFullYear()}-01-01`, end]; if (value === "quarter") { const month = Math.floor(now.getUTCMonth() / 3) * 3; return [new Date(Date.UTC(now.getUTCFullYear(), month, 1)).toISOString().slice(0, 10), end]; } if (value === "previous") { const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)); const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0)); return [first.toISOString().slice(0, 10), last.toISOString().slice(0, 10)]; } return [`${end.slice(0, 7)}-01`, end]; }

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string }> }) {
  const user = await requirePermission("finance.view");
  const params = await searchParams;
  const [from, to] = range(params.range, params.from, params.to);
  const demoMode = isDemoUser(user);
  const supabase = demoMode ? null : await createClient();
  const [{ data: summary }, { data: pnl }, { data: trend }, { data: overdue }, { data: payments }, { data: expenses }, { data: queue }] = await Promise.all([
    demoMode ? Promise.resolve({ data: demoFinanceSummary() }) : supabase!.rpc("finance_dashboard_summary", { date_from: from, date_to: to }),
    demoMode ? Promise.resolve({ data: [{ revenue: 148000, expenses: 63000, net_profit: 85000 }] }) : supabase!.rpc("finance_profit_loss", { date_from: from, date_to: to }),
    demoMode ? Promise.resolve({ data: demoTrend }) : supabase!.rpc("finance_monthly_trend", { date_from: from, date_to: to }),
    demoMode ? Promise.resolve({ data: demoInvoices.filter((item) => ["issued", "partially_paid", "overdue"].includes(item.status)).slice(0, 5) }) : supabase!.from("invoices").select("id,invoice_no,due_date,balance_due,currency_code,status,customer_snapshot").in("status", ["issued", "partially_paid", "overdue"]).lt("due_date", new Date().toISOString().slice(0, 10)).order("due_date").limit(5),
    demoMode ? Promise.resolve({ data: demoPayments.slice(0, 5) }) : supabase!.from("payments").select("id,payment_no,payment_date,amount,currency_code,payment_method,status").order("payment_date", { ascending: false }).limit(5),
    demoMode ? Promise.resolve({ data: demoExpenses.slice(0, 5) }) : supabase!.from("expenses").select("id,expense_no,expense_date,category,grand_total,currency_code,expense_status").order("expense_date", { ascending: false }).limit(5),
    demoMode ? Promise.resolve({ data: demoFinanceQueue }) : supabase!.from("finance_sales_order_queue").select("*").order("finance_ready_at").limit(5),
  ]);
  const metrics = summary as Record<string, number> | null;
  const profit = pnl?.[0];
  const queueHref = hasPermission(user.permissions, "finance.create") ? "/finance/invoices/new" : "/finance/invoices";
  const cards = [["Total receivables", metrics?.total_receivables, WalletCards], ["Overdue invoices", metrics?.overdue_invoices, FileClock, true], ["Invoice value", metrics?.invoice_value, BadgeDollarSign], ["Payments received", metrics?.payments_received, BadgeDollarSign], ["Unpaid expenses", metrics?.unpaid_expenses, ReceiptText], ["Expenses in range", metrics?.expense_value, ReceiptText], ["Net profit", profit?.net_profit, TrendingUp], ["Orders awaiting invoice", metrics?.queue_count, FileClock, true]] as const;

  return <>
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><PageHeader eyebrow="Finance" title="Financial command center" description="Receivables, payables, payments, profitability, and confirmed-order handoffs." /><form className="mb-7 grid gap-2 sm:grid-cols-[170px_140px_140px_auto]"><select name="range" defaultValue={params.range || "month"} className="h-10 rounded-lg border bg-card px-3 text-sm"><option value="month">Current month</option><option value="previous">Previous month</option><option value="quarter">Current quarter</option><option value="year">Current year</option><option value="custom">Custom range</option></select><input type="date" name="from" aria-label="Start date" defaultValue={params.from || from} className="h-10 rounded-lg border bg-card px-3 text-sm" /><input type="date" name="to" aria-label="End date" defaultValue={params.to || to} className="h-10 rounded-lg border bg-card px-3 text-sm" /><button className="h-10 rounded-lg bg-secondary px-4 text-xs font-semibold">Apply</button></form></div>
    <FinanceNav />
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{cards.map(([title, value, Icon, count]) => <Card className="p-5" key={title}><div className="flex items-center justify-between"><div><p className="text-xs font-semibold text-muted-foreground">{title}</p><p className="mt-2 font-display text-2xl font-bold">{count ? Number(value || 0) : formatMoney(Number(value || 0))}</p></div><span className="grid size-10 place-items-center rounded-xl bg-secondary text-primary"><Icon className="size-5" /></span></div></Card>)}</div>
    <div className="mt-5 grid gap-5 xl:grid-cols-2"><Panel title="Overdue invoices" href="/finance/pending" rows={overdue || []} type="invoice" /><Panel title="Finance queue" href={queueHref} rows={queue || []} type="queue" /><Panel title="Recent payments" href="/finance/payments" rows={payments || []} type="payment" /><Panel title="Recent expenses" href="/finance/expenses" rows={expenses || []} type="expense" /></div>
    <Card className="mt-5 p-5"><h2 className="font-display font-semibold">Monthly income versus expense</h2><div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{(trend || []).map((item: any) => <div key={item.month} className="rounded-xl bg-muted/40 p-4"><p className="text-xs font-semibold text-muted-foreground">{item.month}</p><p className="mt-2 text-sm font-bold text-emerald-600">Income {formatMoney(Number(item.income))}</p><p className="mt-1 text-sm font-bold text-amber-600">Expense {formatMoney(Number(item.expense))}</p></div>)}</div></Card>
  </>;
}

function Panel({ title, href, rows, type }: { title: string; href: string; rows: any[]; type: string }) { return <Card className="overflow-hidden"><div className="flex items-center justify-between border-b px-5 py-3"><h2 className="font-display text-sm font-semibold">{title}</h2><Link href={href} className="flex items-center gap-1 text-xs font-semibold text-primary">View all<ArrowRight className="size-3" /></Link></div><div className="divide-y">{rows.length ? rows.map((row) => { const number = row.invoice_no || row.payment_no || row.expense_no || row.sales_order_no; const amount = row.balance_due ?? row.amount ?? row.grand_total; const link = type === "invoice" ? `/finance/invoices/${row.id}` : type === "expense" ? `/finance/expenses/${row.id}` : type === "queue" ? href : "/finance/payments"; return <Link href={link} key={row.id} className="flex items-center gap-3 px-5 py-3 hover:bg-muted/30"><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{number}</p><p className="truncate text-xs text-muted-foreground">{row.category || row.payment_method || row.customer_snapshot?.display_name || row.due_date}</p></div><Badge>{row.status || row.expense_status || row.finance_status}</Badge><span className="text-xs font-semibold">{formatMoney(Number(amount || 0), row.currency_code)}</span></Link>; }) : <p className="p-8 text-center text-xs text-muted-foreground">No records.</p>}</div></Card>; }
