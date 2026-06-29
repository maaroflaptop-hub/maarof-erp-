export type LeaveKind = "Annual Leave" | "Sick Leave" | "Compassionate Leave" | "Unpaid Leave" | string;
export type CompassionateLocation = "within_qatar" | "outside_qatar" | "";

export type Holiday = {
  holiday_date: string;
  title: string;
  is_paid?: boolean;
};

export type LeavePolicyInput = {
  leaveType: LeaveKind;
  startDate: string;
  endDate: string;
  holidays?: Holiday[];
  priorSickDays?: number;
  compassionateLocation?: CompassionateLocation;
  monthlySalary?: number;
};

export type LeavePolicyResult = {
  leaveYear: number;
  calendarDays: number;
  workingDays: number;
  paidDays: number;
  halfPayDays: number;
  unpaidDays: number;
  salaryDeductionAmount: number;
  salaryImpactMonth: string;
  expiresAt: string;
};

const dayMs = 86_400_000;

export function calculateLeavePolicy(input: LeavePolicyInput): LeavePolicyResult {
  const dates = dateRange(input.startDate, input.endDate);
  const holidays = new Set((input.holidays ?? []).filter((item) => item.is_paid !== false).map((item) => item.holiday_date));
  const workingDays = dates.filter((date) => !isWeekend(date) && !holidays.has(toDateKey(date))).length;
  const monthlySalary = Math.max(Number(input.monthlySalary ?? 0), 0);
  const dailySalary = monthlySalary / 30;
  const base = {
    leaveYear: new Date(`${input.startDate}T00:00:00`).getFullYear(),
    calendarDays: dates.length,
    workingDays,
    salaryImpactMonth: input.startDate.slice(0, 7),
    expiresAt: `${new Date(`${input.startDate}T00:00:00`).getFullYear()}-12-31`
  };

  if (input.leaveType === "Sick Leave") {
    const prior = Math.max(Number(input.priorSickDays ?? 0), 0);
    let paidDays = 0;
    let halfPayDays = 0;
    let unpaidDays = 0;
    for (let index = 1; index <= workingDays; index += 1) {
      const sickDay = prior + index;
      if (sickDay <= 15) paidDays += 1;
      else if (sickDay <= 30) halfPayDays += 1;
      else unpaidDays += 1;
    }
    return {
      ...base,
      paidDays,
      halfPayDays,
      unpaidDays,
      salaryDeductionAmount: money((halfPayDays * dailySalary * 0.5) + (unpaidDays * dailySalary))
    };
  }

  if (input.leaveType === "Compassionate Leave") {
    const cap = input.compassionateLocation === "outside_qatar" ? 5 : 3;
    const paidDays = Math.min(workingDays, cap);
    const unpaidDays = Math.max(workingDays - paidDays, 0);
    return {
      ...base,
      paidDays,
      halfPayDays: 0,
      unpaidDays,
      salaryDeductionAmount: money(unpaidDays * dailySalary)
    };
  }

  if (input.leaveType === "Unpaid Leave") {
    return {
      ...base,
      paidDays: 0,
      halfPayDays: 0,
      unpaidDays: workingDays,
      salaryDeductionAmount: money(workingDays * dailySalary)
    };
  }

  return { ...base, paidDays: workingDays, halfPayDays: 0, unpaidDays: 0, salaryDeductionAmount: 0 };
}

export function dateRange(startDate: string, endDate: string) {
  if (!startDate || !endDate || endDate < startDate) return [];
  const dates: Date[] = [];
  const cursor = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  while (cursor.getTime() <= end.getTime()) {
    dates.push(new Date(cursor));
    cursor.setTime(cursor.getTime() + dayMs);
  }
  return dates;
}

export function isWeekend(date: Date) {
  const day = date.getDay();
  return day === 5 || day === 6;
}

export function toDateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function shouldResetPendingSickLeave(row: { leave_type: string; status: string; expires_at?: string | null }, today = toDateKey(new Date())) {
  return row.leave_type === "Sick Leave" && ["submitted", "pending_approval"].includes(row.status) && Boolean(row.expires_at) && row.expires_at! <= today;
}

function money(value: number) {
  return Math.round(value * 100) / 100;
}
