import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowRight, Download, FileClock, ShieldCheck, Target, TrendingUp, UsersRound, WalletCards } from "lucide-react";
import { PageHeader } from "@/components/erp/page-header";
import { CalendarDashboard } from "@/components/sales/calendar-dashboard";
import { SalesNav } from "@/components/sales/sales-nav";
import { TargetManager } from "@/components/sales/performance-client";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { hasPermission } from "@/lib/auth/permissions";
import { isDemoUser } from "@/lib/auth/demo";
import { requirePermission } from "@/lib/auth/session";
import { getDemoCalendarData } from "@/lib/sales/demo-calendar";
import { getDemoPerformanceData } from "@/lib/sales/demo-performance";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils";

type PerformanceData = {
  scope: "self" | "manager" | "department" | "admin";
  canViewMargin: boolean;
  summary: Record<string, number | null>;
  pipeline: { stage: string; count: number; value: number }[];
  team: Array<{
    employeeId: string;
    fullName: string;
    jobTitle: string | null;
    departmentName: string;
    leadCount: number;
    qualifiedValue: number;
    quoteCount: number;
    quoteValue: number;
    acceptedQuoteValue: number;
    orderValue: number;
    fulfilledValue: number;
    marginAmount: number | null;
    targetValue: number;
    achievementPercent: number | null;
  }>;
  targets: Array<{
    id: string;
    employeeId: string;
    employeeName: string;
    metric: string;
    targetValue: number;
    currencyCode: string;
    periodStart: string;
    periodEnd: string;
    status: string;
  }>;
  recentQuotes: any[];
  recentOrders: any[];
  monthlyTrend: { month: string; quoteValue: number; orderValue: number }[];
  pendingActions: Record<string, number>;
};

function monthStart() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

export default async function SalesPerformancePage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const user = await requirePermission("performance.view");
  const params = await searchParams;
  const dateFrom = params.from || monthStart();
  const dateTo = params.to || today();
  const demoMode = isDemoUser(user);
  const supabase = demoMode ? null : await createClient();
  const result = demoMode
    ? { data: getDemoPerformanceData(user.roles, dateFrom, dateTo), error: null }
    : await supabase!.rpc("sales_performance_dashboard", { date_from: dateFrom, date_to: dateTo });
  const calendarResult = demoMode
    ? { data: getDemoCalendarData(user.roles), error: null }
    : await supabase!.rpc("sales_calendar_dashboard", { date_from: dateFrom, date_to: dateTo });
  const { data, error } = result;
  const value = data as PerformanceData | null;
  const emptyLiveCalendar = !demoMode && calendarResult.data && !["people", "events", "leaveRequests", "leaveBalances", "projects", "attendance"].some((key) => Array.isArray((calendarResult.data as any)[key]) && (calendarResult.data as any)[key].length > 0);
  const calendarValue = (emptyLiveCalendar ? getDemoCalendarData(user.roles) : calendarResult.data) as any;
  const calendarDemoMode = demoMode || emptyLiveCalendar;
  const canManage = hasPermission(user.permissions, "performance.manage");
  const canExport = !demoMode && hasPermission(user.permissions, "performance.export");
  const canAssign = hasPermission(user.permissions, "calendar.assign");
  const canApproveLeave = hasPermission(user.permissions, "hr.approve");
  const canManageReminders = hasPermission(user.permissions, "reminders.manage") || hasPermission(user.permissions, "hr.manage") || hasPermission(user.permissions, "admin.manage");

  if (error || !value) {
    return (
      <>
        <PageHeader eyebrow="Sales" title="Performance" description="Sales performance reporting is unavailable right now." />
        <SalesNav />
        <Card className="p-6 text-sm text-red-600">{error?.message || "No performance data returned."}</Card>
      </>
    );
  }

  const summary = value.summary || {};
  const target = Number(summary.targetValue || 0);
  const achieved = Number(summary.orderValue || 0);
  const achievement = target > 0 ? Math.round((achieved / target) * 100) : null;
  const maxPipeline = Math.max(1, ...value.pipeline.map((item) => Number(item.value || 0)));
  const maxTrend = Math.max(1, ...value.monthlyTrend.flatMap((item) => [Number(item.quoteValue || 0), Number(item.orderValue || 0)]));

  return (
    <>
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <PageHeader eyebrow="Sales" title="Performance" description={`${scopeLabel(value.scope)} view for ${dateFrom} to ${dateTo}.`} />
        <div className="mb-7 flex flex-wrap gap-2">
          <form className="flex flex-wrap gap-2">
            <input className="h-10 rounded-lg border bg-background px-3 text-sm" type="date" name="from" defaultValue={dateFrom} />
            <input className="h-10 rounded-lg border bg-background px-3 text-sm" type="date" name="to" defaultValue={dateTo} />
            <button className={buttonVariants({ variant: "secondary" })}>Apply</button>
          </form>
          {canExport && <a className={buttonVariants({ variant: "outline" })} href={`/api/sales/performance/export?from=${dateFrom}&to=${dateTo}`}><Download />Export CSV</a>}
        </div>
      </div>
      <SalesNav />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric title="Team members" value={Number(summary.employees || 0).toLocaleString()} icon={UsersRound} />
        <Metric title="Pipeline value" value={formatMoney(Number(summary.pipelineValue || 0))} icon={Target} />
        <Metric title="Confirmed orders" value={formatMoney(achieved)} icon={WalletCards} />
        <Metric title="Target achieved" value={achievement === null ? "No target" : `${achievement}%`} icon={TrendingUp} />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1fr_.9fr]">
        <Card className="p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-semibold">Pipeline by stage</h2>
              <p className="mt-1 text-xs text-muted-foreground">Lead count and value inside your access scope.</p>
            </div>
            <Badge variant="neutral">{Number(summary.leads || 0)} leads</Badge>
          </div>
          <div className="mt-5 space-y-4">
            {value.pipeline.length ? value.pipeline.map((item) => (
              <div key={item.stage}>
                <div className="mb-1.5 flex justify-between text-xs">
                  <span className="font-semibold capitalize">{item.stage} ({item.count})</span>
                  <span className="text-muted-foreground">{formatMoney(Number(item.value || 0))}</span>
                </div>
                <div className="h-2 rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(4, Number(item.value || 0) / maxPipeline * 100)}%` }} />
                </div>
              </div>
            )) : <p className="rounded-lg bg-muted/50 p-5 text-center text-sm text-muted-foreground">No leads in this period.</p>}
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display font-semibold">Monthly trend</h2>
              <p className="mt-1 text-xs text-muted-foreground">Quotes vs confirmed orders.</p>
            </div>
            {value.canViewMargin && <Badge variant="success"><ShieldCheck className="mr-1 size-3" />Margin visible</Badge>}
          </div>
          <div className="mt-5 space-y-3">
            {value.monthlyTrend.map((item) => (
              <div key={item.month} className="grid grid-cols-[72px_1fr] items-center gap-3 text-xs">
                <span className="font-semibold text-muted-foreground">{item.month}</span>
                <div className="space-y-1.5">
                  <Bar value={Number(item.quoteValue || 0)} max={maxTrend} label={`Quote ${formatMoney(Number(item.quoteValue || 0))}`} />
                  <Bar value={Number(item.orderValue || 0)} max={maxTrend} label={`Order ${formatMoney(Number(item.orderValue || 0))}`} dark />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card className="mt-5 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
          <div>
            <h2 className="font-display font-semibold">Team performance</h2>
            <p className="mt-1 text-xs text-muted-foreground">Ranked by confirmed order value.</p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <Badge variant="warning"><FileClock className="mr-1 size-3" />{value.pendingActions.sentQuotes || 0} sent quotes</Badge>
            <Badge variant="neutral">{value.pendingActions.financeReady || 0} finance ready</Badge>
            <Badge variant="neutral">{value.pendingActions.shippingReady || 0} shipping ready</Badge>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-5 py-3">Employee</th><th className="px-5 py-3">Pipeline</th><th className="px-5 py-3">Quotes</th><th className="px-5 py-3">Orders</th><th className="px-5 py-3">Target</th>{value.canViewMargin && <th className="px-5 py-3">Margin</th>}<th className="px-5 py-3">Achievement</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {value.team.length ? value.team.map((member) => (
                <tr key={member.employeeId} className="hover:bg-muted/30">
                  <td className="px-5 py-4"><p className="font-semibold">{member.fullName}</p><p className="text-xs text-muted-foreground">{member.jobTitle || member.departmentName}</p></td>
                  <td className="px-5 py-4">{formatMoney(Number(member.qualifiedValue || 0))}<p className="text-xs text-muted-foreground">{member.leadCount} leads</p></td>
                  <td className="px-5 py-4">{formatMoney(Number(member.quoteValue || 0))}<p className="text-xs text-muted-foreground">{member.quoteCount} quotes</p></td>
                  <td className="px-5 py-4 font-semibold">{formatMoney(Number(member.orderValue || 0))}<p className="text-xs font-normal text-muted-foreground">Fulfilled {formatMoney(Number(member.fulfilledValue || 0))}</p></td>
                  <td className="px-5 py-4">{formatMoney(Number(member.targetValue || 0))}</td>
                  {value.canViewMargin && <td className="px-5 py-4">{formatMoney(Number(member.marginAmount || 0))}</td>}
                  <td className="px-5 py-4"><Badge variant={(member.achievementPercent || 0) >= 100 ? "success" : (member.achievementPercent || 0) >= 60 ? "warning" : "neutral"}>{member.achievementPercent === null ? "No target" : `${member.achievementPercent}%`}</Badge></td>
                </tr>
              )) : <tr><td className="px-5 py-10 text-center text-muted-foreground" colSpan={value.canViewMargin ? 7 : 6}>No team members in scope.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Recent title="Recent quotations" href="/sales/quotations" rows={value.recentQuotes} idKey="quotation_no" dateKey="quotation_date" />
        <Recent title="Recent orders" href="/sales/orders" rows={value.recentOrders} idKey="sales_order_no" dateKey="order_date" />
      </div>

      {calendarValue && <CalendarDashboard initial={calendarValue} demoMode={calendarDemoMode} canAssign={canAssign} canApprove={canApproveLeave} canManageReminders={canManageReminders} />}

      {canManage && !demoMode && <div className="mt-5"><TargetManager team={value.team.map((member) => ({ employeeId: member.employeeId, fullName: member.fullName }))} targets={value.targets} dateFrom={dateFrom} dateTo={dateTo} /></div>}
    </>
  );
}

function Metric({ title, value, icon: Icon }: { title: string; value: string; icon: LucideIcon }) {
  return <Card className="p-5"><div className="flex items-center justify-between gap-4"><div><p className="text-xs font-semibold text-muted-foreground">{title}</p><p className="mt-2 font-display text-2xl font-bold">{value}</p></div><span className="grid size-10 place-items-center rounded-lg bg-secondary text-primary"><Icon className="size-5" /></span></div></Card>;
}

function Bar({ value, max, label, dark = false }: { value: number; max: number; label: string; dark?: boolean }) {
  return <div className="flex items-center gap-2"><div className="h-2 flex-1 rounded-full bg-muted"><div className={`h-full rounded-full ${dark ? "bg-foreground/70" : "bg-primary"}`} style={{ width: `${Math.max(value ? 4 : 0, value / max * 100)}%` }} /></div><span className="w-40 truncate text-muted-foreground">{label}</span></div>;
}

function Recent({ title, href, rows, idKey, dateKey }: { title: string; href: string; rows: any[]; idKey: string; dateKey: string }) {
  return <Card className="overflow-hidden"><div className="flex items-center justify-between border-b px-5 py-3"><h2 className="font-display text-sm font-semibold">{title}</h2><Link href={href} className="flex items-center gap-1 text-xs font-semibold text-primary">Open<ArrowRight className="size-3" /></Link></div><div className="divide-y">{rows.length ? rows.map((row) => <Link href={`${href}/${row.id}`} key={row.id} className="flex items-center gap-3 px-5 py-3 hover:bg-muted/30"><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{row[idKey]}</p><p className="truncate text-xs text-muted-foreground">{row.customer_snapshot?.display_name || row.customer_snapshot?.legal_name || "Prospect"} - {row[dateKey]}</p></div><Badge>{row.status}</Badge><span className="text-xs font-semibold">{formatMoney(Number(row.grand_total), row.currency_code)}</span></Link>) : <p className="p-6 text-center text-sm text-muted-foreground">No records found.</p>}</div></Card>;
}

function scopeLabel(scope: string) {
  return scope === "admin" ? "Company-wide admin" : scope === "department" ? "Sales department" : scope === "manager" ? "Manager team" : "Personal";
}
