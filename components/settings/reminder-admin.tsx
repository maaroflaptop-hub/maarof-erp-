"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Bell, Loader2, Mail, Save } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

type Settings = { reminder_offsets_minutes?: number[]; meetings_enabled?: boolean; work_enabled?: boolean; leave_enabled?: boolean };
type Outbox = { id: string; recipient_email: string; subject: string; due_at: string; status: string; attempts?: number; last_error?: string | null };

const input = "h-10 w-full rounded-lg border bg-background px-3 text-sm outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/15";
const variant = (status: string) => status === "failed" ? "danger" : status === "sent" ? "success" : status === "pending" ? "warning" : "neutral";

export function ReminderAdmin({ settings, outbox }: { settings: Settings; outbox: Outbox[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function json(url: string, options: RequestInit, message: string) {
    setBusy(true);
    try {
      const response = await fetch(url, { ...options, headers: { "Content-Type": "application/json", ...(options.headers || {}) } });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Request failed");
      toast.success(message);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-5 grid gap-5 xl:grid-cols-[380px_1fr]">
      <Card className="h-fit p-5">
        <div className="flex items-center gap-2"><Bell className="size-5 text-primary" /><h2 className="font-display font-semibold">Reminder settings</h2></div>
        <form className="mt-4 space-y-3" onSubmit={(event) => {
          event.preventDefault();
          const raw = Object.fromEntries(new FormData(event.currentTarget).entries());
          json("/api/sales/reminder-settings", { method: "PATCH", body: JSON.stringify({
            reminder_offsets_minutes: String(raw.reminder_offsets_minutes).split(",").map((item) => Number(item.trim())).filter(Boolean),
            meetings_enabled: Boolean(raw.meetings_enabled),
            work_enabled: Boolean(raw.work_enabled),
            leave_enabled: Boolean(raw.leave_enabled),
          }) }, "Reminder settings saved");
        }}>
          <label><span className="mb-1.5 block text-xs font-semibold text-muted-foreground">Offsets in minutes</span><input className={input} name="reminder_offsets_minutes" defaultValue={(settings.reminder_offsets_minutes || [1440, 60, 15]).join(", ")} /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="meetings_enabled" defaultChecked={settings.meetings_enabled !== false} />Meetings</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="work_enabled" defaultChecked={settings.work_enabled !== false} />Assigned work</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="leave_enabled" defaultChecked={settings.leave_enabled !== false} />Leave</label>
          <Button disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Save />}Save settings</Button>
        </form>
      </Card>
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
          <div><h2 className="font-display font-semibold">Reminder queue</h2><p className="mt-1 text-xs text-muted-foreground">Pending and failed Sales calendar email reminders.</p></div>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => json("/api/sales/reminders/send", { method: "POST" }, "Due reminders processed")}>{busy ? <Loader2 className="animate-spin" /> : <Mail />}Send due</Button>
        </div>
        <div className="divide-y">{outbox.length ? outbox.map((item) => <div key={item.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm"><div className="min-w-0 flex-1"><p className="truncate font-semibold">{item.subject}</p><p className="truncate text-xs text-muted-foreground">{item.recipient_email} - {new Date(item.due_at).toLocaleString()}</p>{item.last_error && <p className="mt-1 text-xs text-red-600">{item.last_error}</p>}</div><Badge variant={variant(item.status)}>{item.status}</Badge>{item.status === "failed" && <Button size="sm" variant="outline" disabled={busy} onClick={() => json("/api/sales/reminders", { method: "PATCH", body: JSON.stringify({ id: item.id }) }, "Reminder queued")}>Retry</Button>}</div>) : <p className="p-8 text-center text-sm text-muted-foreground">No reminder rows yet.</p>}</div>
      </Card>
    </div>
  );
}
