"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { CalendarDays, Check, ChevronLeft, ChevronRight, Loader2, Plus, Save, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { calculateLeavePolicy, shouldResetPendingSickLeave, toDateKey, type CompassionateLocation, type Holiday } from "@/lib/leave/policy";

type UserSummary = {
  id: string;
  fullName: string;
  employeeId: string;
  employeeCode: string;
  jobTitle: string;
  roles: string[];
  canApprove: boolean;
  canAdmin: boolean;
  approvalRole: string | null;
};

type LeaveApplication = {
  id: string;
  request_no: string;
  employee_id: string;
  employee_code: string;
  employee_name: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  working_days: number;
  calendar_days: number;
  reason: string | null;
  description: string | null;
  status: "submitted" | "pending_approval" | "approved" | "rejected" | "cancelled";
  medical_certificate_name: string | null;
  compassionate_location: CompassionateLocation;
  paid_days: number;
  half_pay_days: number;
  unpaid_days: number;
  salary_deduction_amount: number;
  salary_impact_month: string;
  leave_year: number;
  expires_at: string;
  applicant_role: string;
  created_at: string;
};

type SalaryRow = {
  employee_id: string;
  employee_name: string;
  month: string;
  paid_days: number;
  half_pay_days: number;
  unpaid_days: number;
  deduction: number;
};

type LeaveData = {
  user: UserSummary;
  applications: LeaveApplication[];
  holidays: Holiday[];
  salaryImpact: SalaryRow[];
  demoMode: boolean;
};

const leaveTypes = ["Annual Leave", "Sick Leave", "Compassionate Leave", "Unpaid Leave"];
const tabs = ["Calendar", "My Requests", "Approvals", "Paid Holidays", "Salary Impact"] as const;
const input = "h-10 w-full rounded-lg border bg-background px-3 text-sm outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/15";
const area = `${input} h-24 py-2`;
const storageKey = "kaashify-leave-workspace-v1";

export function LeaveWorkspace({ user }: { user: UserSummary }) {
  const [data, setData] = useState<LeaveData>(() => resetExpired(demoData(user)));
  const [activeTab, setActiveTab] = useState<(typeof tabs)[number]>("Calendar");
  const [month, setMonth] = useState(() => new Date(`${today()}T00:00:00`));
  const [selectedStart, setSelectedStart] = useState(today());
  const [selectedEnd, setSelectedEnd] = useState(today());
  const [leaveType, setLeaveType] = useState("Annual Leave");
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [compassionateLocation, setCompassionateLocation] = useState<CompassionateLocation>("within_qatar");
  const [file, setFile] = useState<File | null>(null);
  const [holidayDate, setHolidayDate] = useState(today());
  const [holidayTitle, setHolidayTitle] = useState("");
  const [busy, startTransition] = useTransition();

  useEffect(() => {
    if (user.id.startsWith("demo-")) return;
    let alive = true;
    fetch("/api/leave")
      .then((response) => response.ok ? response.json() : null)
      .then((payload: LeaveData | null) => {
        if (payload && alive) setData(resetExpired(payload));
      })
      .catch(() => null);
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (data.demoMode) localStorage.setItem(storageKey, JSON.stringify(data));
  }, [data]);

  const visibleTabs = tabs.filter((tab) => {
    if (tab === "Approvals") return data.user.canApprove;
    if (tab === "Paid Holidays") return data.user.canAdmin;
    if (tab === "Salary Impact") return data.user.canApprove;
    return true;
  });
  const myRequests = data.applications.filter((item) => item.employee_id === data.user.employeeId);
  const pendingApprovals = data.applications.filter((item) => ["submitted", "pending_approval"].includes(item.status) && canReview(data.user, item));
  const salaryRows = data.salaryImpact.length ? data.salaryImpact : buildSalaryRows(data.applications);
  const policy = calculateLeavePolicy({
    leaveType,
    startDate: selectedStart,
    endDate: selectedEnd,
    holidays: data.holidays,
    priorSickDays: myRequests.filter((item) => item.leave_type === "Sick Leave" && item.status === "approved" && item.leave_year === new Date(`${selectedStart}T00:00:00`).getFullYear()).reduce((sum, item) => sum + Number(item.working_days), 0),
    compassionateLocation,
    monthlySalary: 3000
  });

  function selectDay(day: string) {
    if (!selectedStart || selectedEnd !== selectedStart) {
      setSelectedStart(day);
      setSelectedEnd(day);
      return;
    }
    if (day < selectedStart) {
      setSelectedEnd(selectedStart);
      setSelectedStart(day);
    } else {
      setSelectedEnd(day);
    }
  }

  function submitLeave() {
    if (!reason.trim()) {
      toast.error("Reason is required.");
      return;
    }
    if (leaveType === "Sick Leave" && file && (file.size > 10 * 1024 * 1024 || !["image/png", "image/jpeg"].includes(file.type))) {
      toast.error("Medical certificate must be PNG or JPG and no larger than 10MB.");
      return;
    }
    startTransition(async () => {
      const form = new FormData();
      form.set("leave_type", leaveType);
      form.set("start_date", selectedStart);
      form.set("end_date", selectedEnd);
      form.set("reason", reason);
      form.set("description", description);
      form.set("compassionate_location", compassionateLocation);
      if (file) form.set("medical_certificate", file);

      if (!data.demoMode) {
        const response = await fetch("/api/leave", { method: "POST", body: form });
        const body = await response.json().catch(() => null);
        if (!response.ok) {
          toast.error(body?.error ?? "Leave request failed.");
          return;
        }
        setData((value) => ({ ...value, applications: [body.application, ...value.applications] }));
      } else {
        const application: LeaveApplication = {
          id: crypto.randomUUID(),
          request_no: `LV-${String(data.applications.length + 1).padStart(5, "0")}`,
          employee_id: data.user.employeeId,
          employee_code: data.user.employeeCode,
          employee_name: data.user.fullName,
          leave_type: leaveType,
          start_date: selectedStart,
          end_date: selectedEnd,
          working_days: policy.workingDays,
          calendar_days: policy.calendarDays,
          reason,
          description,
          status: "pending_approval",
          medical_certificate_name: file?.name ?? null,
          compassionate_location: compassionateLocation,
          paid_days: policy.paidDays,
          half_pay_days: policy.halfPayDays,
          unpaid_days: policy.unpaidDays,
          salary_deduction_amount: policy.salaryDeductionAmount,
          salary_impact_month: policy.salaryImpactMonth,
          leave_year: policy.leaveYear,
          expires_at: policy.expiresAt,
          applicant_role: roleForUser(data.user),
          created_at: new Date().toISOString()
        };
        setData((value) => ({ ...value, applications: [application, ...value.applications] }));
      }
      setReason("");
      setDescription("");
      setFile(null);
      toast.success("Leave request submitted.");
    });
  }

  function reviewLeave(id: string, status: "approved" | "rejected" | "pending_approval") {
    startTransition(async () => {
      if (!data.demoMode) {
        const response = await fetch(`/api/leave/${id}/review`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status })
        });
        const body = await response.json().catch(() => null);
        if (!response.ok) {
          toast.error(body?.error ?? "Review failed.");
          return;
        }
      }
      setData((value) => ({
        ...value,
        applications: value.applications.map((item) => item.id === id ? { ...item, status } : item)
      }));
      toast.success(status === "pending_approval" ? "Leave kept pending." : `Leave ${status}.`);
    });
  }

  function saveHoliday() {
    if (!holidayTitle.trim()) {
      toast.error("Holiday title is required.");
      return;
    }
    startTransition(async () => {
      const holiday = { holiday_date: holidayDate, title: holidayTitle.trim(), is_paid: true };
      if (!data.demoMode) {
        const response = await fetch("/api/leave/holidays", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(holiday)
        });
        const body = await response.json().catch(() => null);
        if (!response.ok) {
          toast.error(body?.error ?? "Holiday save failed.");
          return;
        }
      }
      setData((value) => ({ ...value, holidays: [...value.holidays.filter((item) => item.holiday_date !== holiday.holiday_date || item.title !== holiday.title), holiday] }));
      setHolidayTitle("");
      toast.success("Paid holiday added for everyone.");
    });
  }

  return (
    <div className="space-y-5">
      <div className="overflow-x-auto rounded-xl border bg-card p-1.5 shadow-card">
        <nav className="flex min-w-max gap-1" aria-label="Leave navigation">
          {visibleTabs.map((tab) => (
            <button key={tab} onClick={() => setActiveTab(tab)} className={cn("h-9 rounded-lg px-3 text-xs font-semibold transition", activeTab === tab ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>{tab}</button>
          ))}
        </nav>
      </div>

      {activeTab === "Calendar" && (
        <div className="grid gap-5 xl:grid-cols-[1.2fr_.8fr]">
          <Card className="p-5">
            <div className="flex items-center justify-between gap-3">
              <div><h2 className="font-display font-semibold">Leave calendar</h2><p className="mt-1 text-xs text-muted-foreground">Select the days you want to request.</p></div>
              <div className="flex items-center gap-1">
                <Button variant="outline" size="icon" onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month"><ChevronLeft /></Button>
                <Button variant="outline" size="icon" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month"><ChevronRight /></Button>
              </div>
            </div>
            <div className="mt-4 text-center text-sm font-semibold">{month.toLocaleDateString("en", { month: "long", year: "numeric" })}</div>
            <CalendarGrid month={month} start={selectedStart} end={selectedEnd} holidays={data.holidays} requests={myRequests} onSelect={selectDay} />
          </Card>

          <Card className="p-5">
            <h2 className="font-display font-semibold">Submit leave request</h2>
            <div className="mt-4 grid gap-3">
              <select className={input} value={leaveType} onChange={(event) => setLeaveType(event.target.value)}>{leaveTypes.map((type) => <option key={type}>{type}</option>)}</select>
              <div className="grid gap-3 sm:grid-cols-2"><input className={input} type="date" value={selectedStart} onChange={(event) => setSelectedStart(event.target.value)} /><input className={input} type="date" value={selectedEnd} onChange={(event) => setSelectedEnd(event.target.value)} /></div>
              <Button variant="outline" type="button" onClick={() => { const next = `${new Date().getFullYear() + 1}-01-05`; setMonth(new Date(`${next}T00:00:00`)); setSelectedStart(next); setSelectedEnd(next); }}>Plan next year leave</Button>
              {leaveType === "Compassionate Leave" && <select className={input} value={compassionateLocation} onChange={(event) => setCompassionateLocation(event.target.value as CompassionateLocation)}><option value="within_qatar">Within Qatar, 3 paid days</option><option value="outside_qatar">Outside Qatar, 5 paid days</option></select>}
              <input className={input} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Reason for leave" />
              <textarea className={area} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Description" />
              {leaveType === "Sick Leave" && <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-2 text-sm"><span className="truncate">{file ? file.name : "Attach medical certificate image, max 10MB"}</span><Upload className="size-4 text-muted-foreground" /><input className="hidden" type="file" accept="image/png,image/jpeg" onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></label>}
              <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/30 p-3 text-center text-xs">
                <div><p className="font-bold">{policy.workingDays}</p><p className="text-muted-foreground">Working days</p></div>
                <div><p className="font-bold">{policy.leaveYear}</p><p className="text-muted-foreground">Leave year</p></div>
                <div><p className="font-bold">QAR {policy.salaryDeductionAmount}</p><p className="text-muted-foreground">{leaveType === "Compassionate Leave" ? "Absent cut" : "Deduction"}</p></div>
              </div>
              <Button disabled={busy} onClick={submitLeave}>{busy ? <Loader2 className="animate-spin" /> : <Plus />}Submit request</Button>
            </div>
          </Card>
        </div>
      )}

      {activeTab === "My Requests" && <RequestTable rows={myRequests} title="My Requests" empty="No leave requests for the logged-in employee." />}
      {activeTab === "Approvals" && data.user.canApprove && <RequestTable rows={pendingApprovals} title="Leave approvals" empty="No pending leave requests." onReview={reviewLeave} />}
      {activeTab === "Paid Holidays" && data.user.canAdmin && (
        <div className="grid gap-5 lg:grid-cols-[.8fr_1.2fr]">
          <Card className="p-5">
            <h2 className="font-display font-semibold">Paid holiday for everyone</h2>
            <div className="mt-4 grid gap-3">
              <input className={input} type="date" value={holidayDate} onChange={(event) => setHolidayDate(event.target.value)} />
              <input className={input} value={holidayTitle} onChange={(event) => setHolidayTitle(event.target.value)} placeholder="Holiday name, e.g. Eid, Christmas, National Day" />
              <Button disabled={busy} onClick={saveHoliday}>{busy ? <Loader2 className="animate-spin" /> : <Save />}Save paid holiday</Button>
            </div>
          </Card>
          <Card className="overflow-hidden">
            <TableHeader title="Paid holidays" detail={`${data.holidays.length} company-wide`} />
            <div className="divide-y">{data.holidays.map((item) => <div key={`${item.holiday_date}-${item.title}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm"><span className="font-semibold">{item.title}</span><span className="text-muted-foreground">{item.holiday_date}</span></div>)}</div>
          </Card>
        </div>
      )}
      {activeTab === "Salary Impact" && data.user.canApprove && (
        <Card className="overflow-hidden">
          <TableHeader title="Month-end salary impact" detail="Approved paid, half-pay, and unpaid leave days" />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground"><tr><th className="px-4 py-3">Employee</th><th className="px-4 py-3">Month</th><th className="px-4 py-3">Paid</th><th className="px-4 py-3">Half pay</th><th className="px-4 py-3">Absent / full cut</th><th className="px-4 py-3">Deduction</th></tr></thead>
              <tbody className="divide-y">{salaryRows.map((row) => <tr key={`${row.employee_id}-${row.month}`}><td className="px-4 py-3 font-semibold">{row.employee_name}</td><td className="px-4 py-3">{row.month}</td><td className="px-4 py-3">{row.paid_days}</td><td className="px-4 py-3">{row.half_pay_days}</td><td className="px-4 py-3">{row.unpaid_days}</td><td className="px-4 py-3 font-semibold">QAR {row.deduction.toFixed(2)}</td></tr>)}</tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

function CalendarGrid({ month, start, end, holidays, requests, onSelect }: { month: Date; start: string; end: string; holidays: Holiday[]; requests: LeaveApplication[]; onSelect: (day: string) => void }) {
  const days = useMemo(() => monthGrid(month), [month]);
  const holidayMap = new Map(holidays.map((item) => [item.holiday_date, item.title]));
  return (
    <div className="mt-4 grid grid-cols-7 gap-1 text-center text-xs">
      {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <div key={day} className="py-2 font-semibold text-muted-foreground">{day}</div>)}
      {days.map((day, index) => {
        const key = day ? toDateKey(day) : `blank-${index}`;
        const selected = day && key >= start && key <= end;
        const holiday = day ? holidayMap.get(key) : null;
        const leave = day ? requests.find((item) => item.start_date <= key && item.end_date >= key) : null;
        return (
          <button key={key} disabled={!day} onClick={() => day && onSelect(key)} className={cn("min-h-20 rounded-lg border p-2 text-left transition disabled:opacity-0", selected ? "border-primary bg-primary/10" : "bg-background hover:bg-muted", holiday && "border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30")}>
            {day && <><span className="font-semibold">{day.getDate()}</span>{holiday && <p className="mt-1 truncate text-[10px] font-semibold text-emerald-700">{holiday}</p>}{leave && <p className="mt-1 truncate text-[10px] text-amber-700">{leave.leave_type}</p>}</>}
          </button>
        );
      })}
    </div>
  );
}

function RequestTable({ rows, title, empty, onReview }: { rows: LeaveApplication[]; title: string; empty: string; onReview?: (id: string, status: "approved" | "rejected" | "pending_approval") => void }) {
  return (
    <Card className="overflow-hidden">
      <TableHeader title={title} detail={`${rows.length} records`} />
      {rows.length ? <div className="overflow-x-auto">
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground"><tr><th className="px-4 py-3">Request</th><th className="px-4 py-3">Employee</th><th className="px-4 py-3">Leave</th><th className="px-4 py-3">Dates</th><th className="px-4 py-3">Reason</th><th className="px-4 py-3">Pay impact</th><th className="px-4 py-3">Status</th><th className="px-4 py-3"></th></tr></thead>
          <tbody className="divide-y">{rows.map((row) => <tr key={row.id}><td className="px-4 py-3 font-semibold">{row.request_no}</td><td className="px-4 py-3">{row.employee_name}<p className="text-xs text-muted-foreground">{row.employee_code}</p></td><td className="px-4 py-3">{row.leave_type}<p className="text-xs text-muted-foreground">{row.medical_certificate_name ?? (row.compassionate_location ? row.compassionate_location.replace("_", " ") : "")}</p></td><td className="px-4 py-3">{row.start_date} to {row.end_date}<p className="text-xs text-muted-foreground">{row.working_days} working days, {row.leave_year}</p></td><td className="px-4 py-3">{row.reason}<p className="text-xs text-muted-foreground">{row.description}</p></td><td className="px-4 py-3">Paid {row.paid_days}, half {row.half_pay_days}, absent {row.unpaid_days}<p className="text-xs font-semibold">QAR {Number(row.salary_deduction_amount).toFixed(2)}</p></td><td className="px-4 py-3"><Badge variant={statusVariant(row.status)}>{row.status.replace("_", " ")}</Badge></td><td className="px-4 py-3">{onReview && <div className="flex gap-1"><Button size="icon" variant="ghost" onClick={() => onReview(row.id, "approved")} aria-label="Approve"><Check className="text-emerald-600" /></Button><Button size="icon" variant="ghost" onClick={() => onReview(row.id, "pending_approval")} aria-label="Keep pending"><CalendarDays /></Button><Button size="icon" variant="ghost" onClick={() => onReview(row.id, "rejected")} aria-label="Reject"><X className="text-red-600" /></Button></div>}</td></tr>)}</tbody>
        </table>
      </div> : <p className="p-8 text-center text-sm text-muted-foreground">{empty}</p>}
    </Card>
  );
}

function TableHeader({ title, detail }: { title: string; detail: string }) {
  return <div className="flex items-center justify-between gap-3 border-b px-5 py-4"><h2 className="font-display font-semibold">{title}</h2><span className="text-xs text-muted-foreground">{detail}</span></div>;
}

function demoData(user: UserSummary): LeaveData {
  if (typeof window !== "undefined") {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as LeaveData;
        return { ...parsed, user };
      } catch {
        localStorage.removeItem(storageKey);
      }
    }
  }
  const holiday = { holiday_date: `${new Date().getFullYear()}-12-18`, title: "National Day", is_paid: true };
  const seed = calculateLeavePolicy({ leaveType: "Sick Leave", startDate: `${new Date().getFullYear()}-06-01`, endDate: `${new Date().getFullYear()}-06-03`, monthlySalary: 3000 });
  const demoApplicant = user.roles.includes("sales_hod")
    ? { employee_id: "demo-sales_manager", employee_code: "SALES_MANAGER", employee_name: "Maya Thomas", applicant_role: "sales_manager" }
    : user.roles.includes("sales_manager")
      ? { employee_id: "demo-sales_representative", employee_code: "SALES_EMPLOYEE", employee_name: "Ravi Menon", applicant_role: "sales_employee" }
      : { employee_id: "demo-employee", employee_code: "EMP-001", employee_name: "Priya Shah", applicant_role: "employee" };
  const applications: LeaveApplication[] = user.canApprove ? [{
    id: "demo-leave-1",
    request_no: "LV-00001",
    employee_id: demoApplicant.employee_id,
    employee_code: demoApplicant.employee_code,
    employee_name: demoApplicant.employee_name,
    leave_type: "Sick Leave",
    start_date: `${new Date().getFullYear()}-06-01`,
    end_date: `${new Date().getFullYear()}-06-03`,
    working_days: seed.workingDays,
    calendar_days: seed.calendarDays,
    reason: "Fever",
    description: "Medical rest requested.",
    status: "pending_approval",
    medical_certificate_name: "medical-certificate.jpg",
    compassionate_location: "",
    paid_days: seed.paidDays,
    half_pay_days: seed.halfPayDays,
    unpaid_days: seed.unpaidDays,
    salary_deduction_amount: seed.salaryDeductionAmount,
    salary_impact_month: seed.salaryImpactMonth,
    leave_year: seed.leaveYear,
    expires_at: seed.expiresAt,
    applicant_role: demoApplicant.applicant_role,
    created_at: new Date().toISOString()
  }] : [];
  return { user, applications, holidays: [holiday], salaryImpact: [], demoMode: true };
}

function canReview(user: UserSummary, row: LeaveApplication) {
  if (user.canAdmin || user.roles.includes("hr_manager") || user.roles.includes("admin") || user.roles.includes("super_admin")) return true;
  return row.applicant_role === user.approvalRole;
}

function roleForUser(user: UserSummary) {
  if (user.roles.includes("sales_representative")) return "sales_employee";
  if (user.roles.includes("sales_manager")) return "sales_manager";
  if (user.roles.includes("sales_hod")) return "sales_hod";
  return user.roles[0] ?? "employee";
}

function resetExpired(data: LeaveData): LeaveData {
  return {
    ...data,
    applications: data.applications.map((item) => shouldResetPendingSickLeave(item) ? { ...item, status: "cancelled" } : item)
  };
}

function buildSalaryRows(applications: LeaveApplication[]) {
  const rows = new Map<string, SalaryRow>();
  for (const item of applications.filter((row) => row.status === "approved")) {
    const key = `${item.employee_id}-${item.salary_impact_month}`;
    const current = rows.get(key) ?? { employee_id: item.employee_id, employee_name: item.employee_name, month: item.salary_impact_month, paid_days: 0, half_pay_days: 0, unpaid_days: 0, deduction: 0 };
    current.paid_days += Number(item.paid_days);
    current.half_pay_days += Number(item.half_pay_days);
    current.unpaid_days += Number(item.unpaid_days);
    current.deduction += Number(item.salary_deduction_amount);
    rows.set(key, current);
  }
  return [...rows.values()];
}

function monthGrid(month: Date) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const days: Array<Date | null> = Array.from({ length: first.getDay() }, () => null);
  for (let day = 1; day <= last.getDate(); day += 1) days.push(new Date(month.getFullYear(), month.getMonth(), day));
  while (days.length % 7) days.push(null);
  return days;
}

function addMonths(date: Date, amount: number) {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1);
}

function today() {
  return toDateKey(new Date());
}

function statusVariant(status: string) {
  if (status === "approved") return "success";
  if (status === "rejected" || status === "cancelled") return "danger";
  return "warning";
}
