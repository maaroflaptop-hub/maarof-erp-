import { PageHeader } from "@/components/erp/page-header";
import { CalendarDashboard } from "@/components/sales/calendar-dashboard";
import { SalesNav } from "@/components/sales/sales-nav";
import { Card } from "@/components/ui/card";
import { hasPermission } from "@/lib/auth/permissions";
import { isDemoUser } from "@/lib/auth/demo";
import { requirePermission } from "@/lib/auth/session";
import { getDemoCalendarData } from "@/lib/sales/demo-calendar";
import { createClient } from "@/lib/supabase/server";

function monthStart() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

export default async function SalesCalendarPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const user = await requirePermission("calendar.view");
  const params = await searchParams;
  const dateFrom = params.from || monthStart();
  const dateTo = params.to || today();
  const demoMode = isDemoUser(user);
  const result = demoMode
    ? { data: getDemoCalendarData(user.roles), error: null }
    : await (await createClient())!.rpc("sales_calendar_dashboard", { date_from: dateFrom, date_to: dateTo });
  const emptyLiveData = !demoMode && result.data && !["people", "events", "leaveRequests", "leaveBalances", "projects", "attendance"].some((key) => Array.isArray((result.data as any)[key]) && (result.data as any)[key].length > 0);
  const calendarData = emptyLiveData ? getDemoCalendarData(user.roles) : result.data;
  const localDemoMode = demoMode || emptyLiveData;

  if (result.error || !calendarData) {
    return <>
      <PageHeader eyebrow="Sales" title="Calendar" description="Calendar data is unavailable right now." />
      <SalesNav />
      <Card className="p-6 text-sm text-red-600">{result.error?.message || "No calendar data returned."}</Card>
    </>;
  }

  return <>
    <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
      <PageHeader eyebrow="Sales" title="Calendar" description="Meetings, assigned work, leave, attendance, projects, and reminders for your access level." />
      <form className="mb-7 flex flex-wrap gap-2">
        <input className="h-10 rounded-lg border bg-background px-3 text-sm" type="date" name="from" defaultValue={dateFrom} />
        <input className="h-10 rounded-lg border bg-background px-3 text-sm" type="date" name="to" defaultValue={dateTo} />
        <button className="h-10 rounded-lg bg-secondary px-4 text-xs font-semibold text-secondary-foreground">Apply</button>
      </form>
    </div>
    <SalesNav />
    <CalendarDashboard
      initial={calendarData as any}
      demoMode={localDemoMode}
      canAssign={hasPermission(user.permissions, "calendar.assign")}
      canApprove={hasPermission(user.permissions, "hr.approve")}
      canManageReminders={hasPermission(user.permissions, "reminders.manage") || hasPermission(user.permissions, "hr.manage") || hasPermission(user.permissions, "admin.manage")}
    />
  </>;
}
