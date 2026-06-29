"use client";

import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { Bell, CalendarDays, Check, ClipboardCheck, FileCheck2, MessageSquareText, ShieldCheck, Target, TrendingUp, WalletCards } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatMoney } from "@/lib/utils";

type Props = { performance: any; calendar: any; userName: string };

const statusVariant = (status: string) => status === "completed" || status === "approved" || status === "won" ? "success" : status === "rejected" || status === "failed" || status === "at_risk" ? "danger" : status === "pending" || status === "late" ? "warning" : "neutral";

export function EmployeeWorkspace({ performance, calendar, userName }: Props) {
  const [done, setDone] = useState<string[]>([]);
  const [alertsRead, setAlertsRead] = useState(false);
  const [reviewSent, setReviewSent] = useState(false);
  const [policyOk, setPolicyOk] = useState(false);
  const me = performance?.team?.[0] || {};
  const events = calendar?.events || [];
  const projects = calendar?.projects || [];
  const balances = calendar?.leaveBalances || [];
  const leaves = calendar?.leaveRequests || [];
  const quotes = performance?.recentQuotes || [];
  const orders = performance?.recentOrders || [];
  const today = new Date().toISOString().slice(0, 10);
  const todaysEvents = events.filter((event: any) => String(event.start_at || "").startsWith(today)).slice(0, 4);
  const openWork = events.filter((event: any) => event.event_type === "work" && !["completed", "cancelled"].includes(done.includes(event.id) ? "completed" : event.status)).slice(0, 6);
  const alerts = useMemo(() => [
    ...projects.filter((item: any) => item.status === "at_risk").map((item: any) => `Project at risk: ${item.project_name}`),
    ...leaves.filter((item: any) => item.status === "pending").map((item: any) => `Leave pending: ${item.start_date}`),
    ...quotes.filter((item: any) => ["sent", "draft"].includes(item.status)).slice(0, 2).map((item: any) => `Quote action: ${item.quotation_no}`),
  ], [projects, leaves, quotes]);
  const commission = Math.round(Number(me.orderValue || 0) * 0.02);

  return <div className="mb-5 space-y-5">
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[.16em] text-muted-foreground">My Sales Workspace</p>
          <h2 className="mt-2 font-display text-2xl font-bold">Good day, {userName.split(" ")[0]}</h2>
          <p className="mt-1 text-sm text-muted-foreground">Your day, targets, follow-ups, leave, alerts, and review notes in one place.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/sales/calendar"><Button variant="outline"><CalendarDays />Calendar</Button></Link>
          <Link href="/sales/performance"><Button variant="outline"><TrendingUp />Performance</Button></Link>
        </div>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric title="Target achieved" value={me.achievementPercent == null ? "No target" : `${me.achievementPercent}%`} icon={Target} />
        <Metric title="Order value" value={formatMoney(Number(me.orderValue || 0))} icon={WalletCards} />
        <Metric title="Open work" value={String(openWork.length)} icon={ClipboardCheck} />
        <Metric title="Est. incentive" value={formatMoney(commission)} icon={ShieldCheck} />
      </div>
    </Card>

    <div className="grid gap-5 xl:grid-cols-[1fr_.9fr]">
      <Panel title="My day" icon={CalendarDays} action={<Link href="/sales/calendar" className="text-xs font-semibold text-primary">Open full calendar</Link>}>
        <Rows rows={todaysEvents.length ? todaysEvents : events.slice(0, 4)} render={(item: any) => <Row key={item.id} title={item.title} detail={`${item.event_type} - ${new Date(item.start_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`} status={item.status} />} empty="No events today." />
      </Panel>
      <Panel title="Personal work queue" icon={ClipboardCheck}>
        <Rows rows={openWork} render={(item: any) => <div key={item.id} className="flex items-center gap-3 px-5 py-3 text-sm"><div className="min-w-0 flex-1"><p className="truncate font-semibold">{item.title}</p><p className="truncate text-xs text-muted-foreground">{item.description || "Assigned sales work"}</p></div><Button size="sm" variant="outline" onClick={() => setDone((value) => [...value, item.id])}>Done</Button></div>} empty="No open work." />
      </Panel>
    </div>

    <div className="grid gap-5 xl:grid-cols-3">
      <Panel title="Customer follow-ups" icon={MessageSquareText}>
        <Rows rows={projects.slice(0, 5)} render={(item: any) => <Row key={item.id} title={item.customer_name} detail={`${item.next_action} - due ${item.due_date}`} status={item.status} />} empty="No customer follow-ups." />
      </Panel>
      <Panel title="Leave wallet" icon={CalendarDays}>
        <Rows rows={balances.slice(0, 4)} render={(item: any) => <Row key={`${item.employee_id}-${item.leave_type_id}`} title={item.leave_type_name} detail={`${item.remaining_days} left, ${item.used_days} used, ${item.pending_days} pending`} status={item.pending_days ? "pending" : "approved"} />} empty="No leave balances." />
      </Panel>
      <Panel title="Alerts inbox" icon={Bell} action={<Button size="sm" variant="outline" onClick={() => setAlertsRead(true)}>Mark read</Button>}>
        {alertsRead ? <p className="p-6 text-center text-sm text-muted-foreground">All alerts cleared.</p> : <Rows rows={alerts.slice(0, 5)} render={(item: string) => <Row key={item} title={item} detail="Needs attention" status="pending" />} empty="No alerts." />}
      </Panel>
    </div>

    <div className="grid gap-5 xl:grid-cols-[1fr_1fr]">
      <Panel title="Quotes and orders" icon={FileCheck2}>
        <div className="grid gap-0 md:grid-cols-2">
          <Rows rows={quotes.slice(0, 4)} render={(item: any) => <Row key={item.id} title={item.quotation_no} detail={formatMoney(Number(item.grand_total || 0), item.currency_code)} status={item.status} />} empty="No quotes." />
          <Rows rows={orders.slice(0, 4)} render={(item: any) => <Row key={item.id} title={item.sales_order_no} detail={formatMoney(Number(item.grand_total || 0), item.currency_code)} status={item.status} />} empty="No orders." />
        </div>
      </Panel>
      <Panel title="Self review and feedback" icon={MessageSquareText}>
        <form className="space-y-3 p-5" onSubmit={(event) => { event.preventDefault(); setReviewSent(true); }}>
          <textarea className="h-24 w-full rounded-lg border bg-background p-3 text-sm outline-none focus:ring-2 focus:ring-primary/15" required placeholder="Wins, blockers, lost deals, learning needs" />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">{reviewSent ? "Self review saved for manager review." : "Monthly note visible to your manager."}</p>
            <Button size="sm"><Check />Submit review</Button>
          </div>
        </form>
        <div className="border-t px-5 py-3 text-sm"><p className="font-semibold">Manager feedback</p><p className="mt-1 text-xs text-muted-foreground">Focus on proposal follow-up speed and product training completion.</p></div>
      </Panel>
    </div>

    <Panel title="Compliance center" icon={ShieldCheck} action={<Button size="sm" variant={policyOk ? "secondary" : "outline"} onClick={() => setPolicyOk(true)}>{policyOk ? "Acknowledged" : "Acknowledge"}</Button>}>
      <div className="grid gap-3 p-5 md:grid-cols-3">
        {["Medical device sales policy", "Product training certificate", "Customer data handling"].map((item, index) => <div key={item} className="rounded-lg border p-3 text-sm"><p className="font-semibold">{item}</p><p className="mt-1 text-xs text-muted-foreground">{index === 1 ? "Expires in 42 days" : "Current"}</p></div>)}
      </div>
    </Panel>
  </div>;
}

function Metric({ title, value, icon: Icon }: { title: string; value: string; icon: LucideIcon }) {
  return <div className="rounded-xl border bg-muted/20 p-4"><div className="flex items-center justify-between"><span><p className="text-xs font-semibold text-muted-foreground">{title}</p><p className="mt-2 font-display text-xl font-bold">{value}</p></span><span className="grid size-10 place-items-center rounded-lg bg-secondary text-primary"><Icon /></span></div></div>;
}

function Panel({ title, icon: Icon, action, children }: { title: string; icon: LucideIcon; action?: ReactNode; children: ReactNode }) {
  return <Card className="overflow-hidden"><div className="flex items-center justify-between gap-3 border-b px-5 py-4"><div className="flex items-center gap-2"><Icon className="size-5 text-primary" /><h3 className="font-display font-semibold">{title}</h3></div>{action}</div>{children}</Card>;
}

function Rows({ rows, render, empty }: { rows: any[]; render: (item: any) => ReactNode; empty: string }) {
  return <div className="divide-y">{rows.length ? rows.map(render) : <p className="p-6 text-center text-sm text-muted-foreground">{empty}</p>}</div>;
}

function Row({ title, detail, status }: { title: string; detail: string; status: string }) {
  return <div className="flex items-center gap-3 px-5 py-3 text-sm"><div className="min-w-0 flex-1"><p className="truncate font-semibold">{title}</p><p className="truncate text-xs text-muted-foreground">{detail}</p></div><Badge variant={statusVariant(status)}>{status.replaceAll("_", " ")}</Badge></div>;
}
