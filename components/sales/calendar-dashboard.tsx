"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Bell, BriefcaseBusiness, CalendarDays, Check, Clock, Loader2, Mail, Save, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

type Person = { id: string; full_name: string; job_title?: string | null; department_name?: string | null };
type Event = { id: string; employee_id: string; employee_name?: string; event_type: "meeting" | "work" | "leave"; title: string; description?: string | null; start_at: string; end_at: string; status: string; location?: string | null; meeting_url?: string | null; related_leave_request_id?: string | null };
type LeaveRequest = { id: string; employee_id: string; employee_name?: string; leave_type_id: string; leave_type_name?: string; start_date: string; end_date: string; total_days: number; reason?: string | null; status: string };
type LeaveBalance = { employee_id: string; employee_name: string; leave_type_id: string; leave_type_name: string; entitlement: number; used_days: number; pending_days: number; remaining_days: number };
type LeaveType = { id: string; code?: string; name: string; annual_entitlement?: number };
type ReminderSettings = { reminder_offsets_minutes?: number[]; meetings_enabled?: boolean; work_enabled?: boolean; leave_enabled?: boolean };
type Outbox = { id: string; recipient_email: string; subject: string; due_at: string; status: string; attempts?: number; last_error?: string | null };
type Project = { id: string; employee_name: string; project_name: string; customer_name: string; status: string; value: number; next_action: string; due_date: string };
type Attendance = { id: string; employee_name: string; attendance_date: string; status: string; check_in?: string | null; check_out?: string | null; notes?: string | null };
type CalendarData = { scope: string; currentEmployeeId?: string | null; people: Person[]; events: Event[]; leaveRequests: LeaveRequest[]; leaveBalances: LeaveBalance[]; leaveTypes: LeaveType[]; reminderSettings: ReminderSettings; outbox: Outbox[]; projects?: Project[]; attendance?: Attendance[] };

const input = "h-10 w-full rounded-lg border bg-background px-3 text-sm outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/15";
const area = `${input} h-20 py-2`;
const statusVariant = (status: string) => status === "approved" || status === "completed" ? "success" : status === "rejected" || status === "cancelled" || status === "failed" ? "danger" : status === "in_progress" || status === "pending" ? "warning" : "neutral";

export function CalendarDashboard({ initial, demoMode, canAssign, canApprove, canManageReminders }: { initial: CalendarData; demoMode: boolean; canAssign: boolean; canApprove: boolean; canManageReminders: boolean }) {
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const roleTitle = data.scope === "department" ? "Sales HOD calendar" : data.scope === "manager" ? "Manager team calendar" : data.scope === "admin" ? "Admin sales calendar" : "My sales calendar";
  const upcoming = useMemo(() => [...data.events].sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at)).slice(0, 24), [data.events]);
  const workItems = data.events.filter((item) => item.event_type === "work" && !["completed", "cancelled"].includes(item.status));
  const projects = data.projects || [];
  const attendance = data.attendance || [];

  async function request(url: string, options: RequestInit, label: string) {
    setBusy(label);
    try {
      const response = await fetch(url, { ...options, headers: { "Content-Type": "application/json", ...(options.headers || {}) } });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Request failed");
      toast.success(label);
      if (!demoMode) router.refresh();
      return body;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Request failed");
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function saveEvent(form: HTMLFormElement, eventType: "meeting" | "work") {
    const raw = Object.fromEntries(new FormData(form).entries());
    const start = new Date(String(raw.start_at)).toISOString();
    const end = new Date(String(raw.end_at)).toISOString();
    const payload = { ...raw, event_type: eventType, start_at: start, end_at: end };
    if (demoMode) {
      const person = data.people.find((item) => item.id === String(raw.employee_id)) || data.people[0];
      setData((value) => ({ ...value, events: [...value.events, { id: crypto.randomUUID(), employee_id: person.id, employee_name: person.full_name, event_type: eventType, title: String(raw.title), description: String(raw.description || ""), start_at: start, end_at: end, status: eventType === "meeting" ? "approved" : "pending" }] }));
      form.reset();
      toast.success(eventType === "meeting" ? "Meeting created" : "Work assigned");
      return;
    }
    const result = await request("/api/sales/calendar", { method: "POST", body: JSON.stringify(payload) }, eventType === "meeting" ? "Meeting created" : "Work assigned");
    if (result) form.reset();
  }

  async function updateEvent(id: string, status: string) {
    if (demoMode) {
      setData((value) => ({ ...value, events: value.events.map((item) => item.id === id ? { ...item, status } : item) }));
      toast.success("Schedule updated");
      return;
    }
    await request("/api/sales/calendar", { method: "PATCH", body: JSON.stringify({ id, status }) }, "Schedule updated");
  }

  async function saveSettings(form: HTMLFormElement) {
    const raw = Object.fromEntries(new FormData(form).entries());
    const reminder_offsets_minutes = String(raw.reminder_offsets_minutes).split(",").map((item) => Number(item.trim())).filter(Boolean);
    const payload = { reminder_offsets_minutes, meetings_enabled: Boolean(raw.meetings_enabled), work_enabled: Boolean(raw.work_enabled), leave_enabled: Boolean(raw.leave_enabled) };
    if (demoMode) {
      setData((value) => ({ ...value, reminderSettings: payload }));
      toast.success("Reminder settings saved");
      return;
    }
    await request("/api/sales/reminder-settings", { method: "PATCH", body: JSON.stringify(payload) }, "Reminder settings saved");
  }

  async function retryReminder(id: string) {
    if (demoMode) {
      setData((value) => ({ ...value, outbox: value.outbox.map((item) => item.id === id ? { ...item, status: "pending", attempts: 0, last_error: null } : item) }));
      toast.success("Reminder queued");
      return;
    }
    await request("/api/sales/reminders", { method: "PATCH", body: JSON.stringify({ id }) }, "Reminder queued");
  }

  return (
    <div className="mt-5 space-y-5">
      <div className="grid gap-4 lg:grid-cols-[1.2fr_.8fr]">
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="font-display font-semibold">{roleTitle}</h2><p className="mt-1 text-xs text-muted-foreground">Meetings, assigned work, leave, and reminders in one place.</p></div>
            <Badge variant="neutral">{data.people.length} people in scope</Badge>
          </div>
          <div className="mt-5 grid gap-3 md:grid-cols-2">
            <EventForm title="Create meeting" icon="meeting" people={data.people} showPeople={canAssign} busy={busy} onSubmit={(form) => saveEvent(form, "meeting")} />
            {canAssign && <EventForm title="Assign work" icon="work" people={data.people} showPeople busy={busy} onSubmit={(form) => saveEvent(form, "work")} />}
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="font-display font-semibold">Leave requests moved</h2>
          <p className="mt-2 text-sm text-muted-foreground">Use the left-side Leave tab for requests, sick certificates, approvals, paid holidays, and salary impact.</p>
          <Link className="mt-4 inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90" href="/leave"><CalendarDays className="size-4" />Open Leave</Link>
        </Card>
      </div>

      {(projects.length > 0 || attendance.length > 0) && (
        <div className="grid gap-5 xl:grid-cols-[1.1fr_.9fr]">
          <Card className="overflow-hidden">
            <Header icon={BriefcaseBusiness} title="Demo projects" detail={`${projects.length} active records`} />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground"><tr><th className="px-4 py-3">Project</th><th className="px-4 py-3">Owner</th><th className="px-4 py-3">Value</th><th className="px-4 py-3">Next action</th><th className="px-4 py-3">Status</th></tr></thead>
                <tbody className="divide-y">{projects.map((item) => <tr key={item.id}><td className="px-4 py-3"><p className="font-semibold">{item.project_name}</p><p className="text-xs text-muted-foreground">{item.customer_name}</p></td><td className="px-4 py-3">{item.employee_name}</td><td className="px-4 py-3 font-semibold">{formatMoney(item.value)}</td><td className="px-4 py-3"><p>{item.next_action}</p><p className="text-xs text-muted-foreground">{item.due_date}</p></td><td className="px-4 py-3"><Badge variant={statusVariant(item.status === "won" ? "approved" : item.status === "at_risk" ? "pending" : "in_progress")}>{item.status.replaceAll("_", " ")}</Badge></td></tr>)}</tbody>
              </table>
            </div>
          </Card>
          <Card className="overflow-hidden">
            <Header icon={Clock} title="Demo attendance" detail={`${attendance.length} today`} />
            <div className="divide-y">{attendance.map((item) => <div key={item.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm"><div className="min-w-0 flex-1"><p className="truncate font-semibold">{item.employee_name}</p><p className="truncate text-xs text-muted-foreground">{item.attendance_date} - {timeOnly(item.check_in)} to {timeOnly(item.check_out)}{item.notes ? ` - ${item.notes}` : ""}</p></div><Badge variant={item.status === "present" || item.status === "remote" ? "success" : item.status === "absent" ? "danger" : "warning"}>{item.status.replaceAll("_", " ")}</Badge></div>)}</div>
          </Card>
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[1fr_.9fr]">
        <Card className="overflow-hidden">
          <Header icon={CalendarDays} title="Upcoming calendar" detail={`${upcoming.length} visible events`} />
          <div className="divide-y">{upcoming.length ? upcoming.map((item) => <EventRow key={item.id} item={item} canUpdate={item.event_type !== "leave"} onStatus={updateEvent} />) : <Empty text="No calendar events in this range." />}</div>
        </Card>
        <Card className="overflow-hidden">
          <Header icon={BriefcaseBusiness} title="Active work" detail={`${workItems.length} open assignments`} />
          <div className="divide-y">{workItems.length ? workItems.map((item) => <EventRow key={item.id} item={item} canUpdate onStatus={updateEvent} compact />) : <Empty text="No open work assignments." />}</div>
        </Card>
      </div>

      {(canManageReminders || data.outbox.length > 0) && (
        <div className="grid gap-5 xl:grid-cols-[.8fr_1.2fr]">
          {canManageReminders && <ReminderSettingsCard settings={data.reminderSettings} busy={busy} onSubmit={saveSettings} />}
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
              <div className="flex items-center gap-2"><Mail className="size-5 text-primary" /><h2 className="font-display font-semibold">Reminder outbox</h2></div>
              <div className="flex items-center gap-2"><span className="text-xs text-muted-foreground">{data.outbox.filter((item) => item.status === "failed").length} failed</span>{canManageReminders && <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => request("/api/sales/reminders/send", { method: "POST" }, "Due reminders processed")}>Send due</Button>}</div>
            </div>
            <div className="divide-y">{data.outbox.length ? data.outbox.map((item) => <div key={item.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm"><div className="min-w-0 flex-1"><p className="truncate font-semibold">{item.subject}</p><p className="truncate text-xs text-muted-foreground">{item.recipient_email} - {formatDate(item.due_at)}</p>{item.last_error && <p className="mt-1 text-xs text-red-600">{item.last_error}</p>}</div><Badge variant={statusVariant(item.status)}>{item.status}</Badge>{item.status === "failed" && canManageReminders && <Button size="sm" variant="outline" onClick={() => retryReminder(item.id)}>Retry</Button>}</div>) : <Empty text="No reminders queued." />}</div>
          </Card>
        </div>
      )}
    </div>
  );
}

function EventForm({ title, people, showPeople, busy, onSubmit }: { title: string; icon: "meeting" | "work"; people: Person[]; showPeople?: boolean; busy: string | null; onSubmit: (form: HTMLFormElement) => void }) {
  const now = new Date();
  now.setMinutes(0, 0, 0);
  const later = new Date(now.getTime() + 60 * 60 * 1000);
  return <form className="rounded-xl border bg-muted/20 p-4" onSubmit={(event) => { event.preventDefault(); onSubmit(event.currentTarget); }}>
    <h3 className="mb-3 text-sm font-semibold">{title}</h3>
    <div className="grid gap-3">
      {showPeople && <select className={input} name="employee_id" required>{people.map((person) => <option key={person.id} value={person.id}>{person.full_name}</option>)}</select>}
      <input className={input} name="title" required placeholder="Title" />
      <div className="grid gap-3 sm:grid-cols-2"><input className={input} type="datetime-local" name="start_at" defaultValue={toLocal(now)} required /><input className={input} type="datetime-local" name="end_at" defaultValue={toLocal(later)} required /></div>
      <input className={input} name="location" placeholder="Location or meeting link" />
      <textarea className={area} name="description" placeholder="Notes" />
      <Button disabled={Boolean(busy)}>{busy === title ? <Loader2 className="animate-spin" /> : <Save />}{title}</Button>
    </div>
  </form>;
}

function EventRow({ item, canUpdate, onStatus, compact = false }: { item: Event; canUpdate: boolean; compact?: boolean; onStatus: (id: string, status: string) => void }) {
  return <div className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
    <span className="grid size-9 place-items-center rounded-lg bg-secondary text-primary">{item.event_type === "meeting" ? <CalendarDays /> : item.event_type === "work" ? <BriefcaseBusiness /> : <Clock />}</span>
    <div className="min-w-0 flex-1"><p className="truncate font-semibold">{item.title}</p><p className="truncate text-xs text-muted-foreground">{item.employee_name || "Me"} - {formatDate(item.start_at)}{!compact && item.location ? ` - ${item.location}` : ""}</p></div>
    <Badge variant={statusVariant(item.status)}>{item.status.replaceAll("_", " ")}</Badge>
    {canUpdate && item.status !== "cancelled" && item.status !== "completed" && <div className="flex gap-1"><Button size="sm" variant="outline" onClick={() => onStatus(item.id, "in_progress")}>Start</Button><Button size="sm" variant="outline" onClick={() => onStatus(item.id, "completed")}>Done</Button><Button size="sm" variant="ghost" onClick={() => onStatus(item.id, "cancelled")}><X /></Button></div>}
  </div>;
}

function LeaveRow({ item, currentEmployeeId, canApprove, onReview, onCancel }: { item: LeaveRequest; currentEmployeeId?: string | null; canApprove: boolean; onReview: (id: string, decision: "approved" | "rejected") => void; onCancel: (id: string) => void }) {
  return <div className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
    <div className="min-w-0 flex-1"><p className="truncate font-semibold">{item.employee_name || "Me"} - {item.leave_type_name || "Leave"}</p><p className="truncate text-xs text-muted-foreground">{item.start_date} to {item.end_date} - {item.total_days} days - {item.reason}</p></div>
    <Badge variant={statusVariant(item.status)}>{item.status}</Badge>
    {item.status === "pending" && canApprove && <div className="flex gap-1"><Button size="icon" variant="ghost" onClick={() => onReview(item.id, "approved")} aria-label="Approve leave"><Check className="text-emerald-600" /></Button><Button size="icon" variant="ghost" onClick={() => onReview(item.id, "rejected")} aria-label="Reject leave"><X className="text-red-600" /></Button></div>}
    {item.status === "pending" && item.employee_id === currentEmployeeId && <Button size="sm" variant="outline" onClick={() => onCancel(item.id)}>Cancel</Button>}
  </div>;
}

function ReminderSettingsCard({ settings, busy, onSubmit }: { settings: ReminderSettings; busy: string | null; onSubmit: (form: HTMLFormElement) => void }) {
  return <Card className="p-5">
    <div className="flex items-center gap-2"><Bell className="size-5 text-primary" /><h2 className="font-display font-semibold">Reminder settings</h2></div>
    <form className="mt-4 space-y-3" onSubmit={(event) => { event.preventDefault(); onSubmit(event.currentTarget); }}>
      <label><span className="mb-1.5 block text-xs font-semibold text-muted-foreground">Offsets in minutes</span><input className={input} name="reminder_offsets_minutes" defaultValue={(settings.reminder_offsets_minutes || [1440, 60, 15]).join(", ")} /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="meetings_enabled" defaultChecked={settings.meetings_enabled !== false} />Meetings</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="work_enabled" defaultChecked={settings.work_enabled !== false} />Assigned work</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="leave_enabled" defaultChecked={settings.leave_enabled !== false} />Leave</label>
      <Button disabled={Boolean(busy)}>{busy === "Reminder settings saved" ? <Loader2 className="animate-spin" /> : <Save />}Save settings</Button>
    </form>
  </Card>;
}

function Header({ icon: Icon, title, detail }: { icon: typeof CalendarDays; title: string; detail: string }) {
  return <div className="flex items-center justify-between gap-3 border-b px-5 py-4"><div className="flex items-center gap-2"><Icon className="size-5 text-primary" /><h2 className="font-display font-semibold">{title}</h2></div><span className="text-xs text-muted-foreground">{detail}</span></div>;
}

function Empty({ text }: { text: string }) {
  return <p className="p-8 text-center text-sm text-muted-foreground">{text}</p>;
}

function toLocal(date: Date) {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function formatDate(value: string) {
  return new Date(value).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function timeOnly(value?: string | null) {
  return value ? new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "-";
}

function formatMoney(value: number) {
  return new Intl.NumberFormat("en", { style: "currency", currency: "QAR", maximumFractionDigits: 0 }).format(value);
}
