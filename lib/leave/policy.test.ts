import { describe, expect, it } from "vitest";
import { canApproveLeaveForRole } from "../auth/permissions";
import { calculateLeavePolicy, shouldResetPendingSickLeave } from "./policy";

describe("leave policy", () => {
  it("keeps first 15 sick working days paid", () => {
    const result = calculateLeavePolicy({ leaveType: "Sick Leave", startDate: "2026-06-01", endDate: "2026-06-21", monthlySalary: 3000 });
    expect(result.workingDays).toBe(15);
    expect(result.paidDays).toBe(15);
    expect(result.salaryDeductionAmount).toBe(0);
  });

  it("deducts half pay for sick days 16 through 30", () => {
    const result = calculateLeavePolicy({ leaveType: "Sick Leave", startDate: "2026-06-01", endDate: "2026-06-03", priorSickDays: 15, monthlySalary: 3000 });
    expect(result.halfPayDays).toBe(3);
    expect(result.salaryDeductionAmount).toBe(150);
  });

  it("deducts full pay for sick days 31 onward", () => {
    const result = calculateLeavePolicy({ leaveType: "Sick Leave", startDate: "2026-06-01", endDate: "2026-06-03", priorSickDays: 30, monthlySalary: 3000 });
    expect(result.unpaidDays).toBe(3);
    expect(result.salaryDeductionAmount).toBe(300);
  });

  it("caps compassionate paid leave by location", () => {
    const qatar = calculateLeavePolicy({ leaveType: "Compassionate Leave", startDate: "2026-06-01", endDate: "2026-06-07", compassionateLocation: "within_qatar", monthlySalary: 3000 });
    const outside = calculateLeavePolicy({ leaveType: "Compassionate Leave", startDate: "2026-06-01", endDate: "2026-06-07", compassionateLocation: "outside_qatar", monthlySalary: 3000 });
    expect(qatar.paidDays).toBe(3);
    expect(qatar.unpaidDays).toBe(2);
    expect(outside.paidDays).toBe(5);
    expect(outside.unpaidDays).toBe(0);
  });

  it("counts over-limit compassionate leave as absent full-pay cuts", () => {
    const qatar = calculateLeavePolicy({ leaveType: "Compassionate Leave", startDate: "2026-06-01", endDate: "2026-06-10", compassionateLocation: "within_qatar", monthlySalary: 3000 });
    const outside = calculateLeavePolicy({ leaveType: "Compassionate Leave", startDate: "2026-06-01", endDate: "2026-06-10", compassionateLocation: "outside_qatar", monthlySalary: 3000 });
    expect(qatar.paidDays).toBe(3);
    expect(qatar.unpaidDays).toBe(5);
    expect(qatar.salaryDeductionAmount).toBe(500);
    expect(outside.paidDays).toBe(5);
    expect(outside.unpaidDays).toBe(3);
    expect(outside.salaryDeductionAmount).toBe(300);
  });

  it("excludes paid holidays from working-day counts", () => {
    const result = calculateLeavePolicy({
      leaveType: "Annual Leave",
      startDate: "2026-06-01",
      endDate: "2026-06-03",
      holidays: [{ holiday_date: "2026-06-02", title: "Paid holiday", is_paid: true }]
    });
    expect(result.workingDays).toBe(2);
  });

  it("resets pending sick leave at year end", () => {
    expect(shouldResetPendingSickLeave({ leave_type: "Sick Leave", status: "pending_approval", expires_at: "2026-12-31" }, "2026-12-31")).toBe(true);
    expect(shouldResetPendingSickLeave({ leave_type: "Annual Leave", status: "pending_approval", expires_at: "2026-12-31" }, "2026-12-31")).toBe(false);
  });

  it("keeps sales leave approvals in the HOD to manager to employee ladder", () => {
    expect(canApproveLeaveForRole({ roles: ["sales_hod"] }, "sales_manager")).toBe(true);
    expect(canApproveLeaveForRole({ roles: ["sales_hod"] }, "sales_employee")).toBe(false);
    expect(canApproveLeaveForRole({ roles: ["sales_manager"] }, "sales_employee")).toBe(true);
    expect(canApproveLeaveForRole({ roles: ["sales_representative"] }, "sales_employee")).toBe(false);
  });
});
