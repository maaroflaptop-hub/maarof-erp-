import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { hasPermission, permissionsForRoles } from "../auth/permissions";
import { allocationBalance, ageingBucket, invoiceTotals, profitAndLoss } from "./calculations";
import { canCreateInvoiceFromOrder, orderFinanceStatus } from "./workflow";

describe("Phase 5 finance rules", () => {
  it("only invoices eligible confirmed sales orders once", () => {
    expect(canCreateInvoiceFromOrder({ status: "confirmed", financeStatus: "ready", hasActiveInvoice: false })).toBe(true);
    expect(canCreateInvoiceFromOrder({ status: "draft", financeStatus: "pending", hasActiveInvoice: false })).toBe(false);
    expect(canCreateInvoiceFromOrder({ status: "confirmed", financeStatus: "ready", hasActiveInvoice: true })).toBe(false);
  });

  it("calculates invoice totals with exact minor units", () => {
    expect(invoiceTotals([{ subtotal: "100.10", discount: "5.05", tax: "4.75" }, { subtotal: "20.20", discount: "0", tax: "1.01" }])).toEqual({ subtotal: "120.30", discountTotal: "5.05", taxTotal: "5.76", grandTotal: "121.01" });
  });

  it("updates allocation balances and order finance status", () => {
    expect(allocationBalance("100.00", ["25.25", "24.75"])).toEqual({ allocated: "50.00", balance: "50.00", status: "partially_paid" });
    expect(() => allocationBalance("100.00", ["100.01"])).toThrow("Allocations exceed document total");
    expect(orderFinanceStatus([{ status: "issued", amountPaid: "50.00", balanceDue: "50.00" }])).toBe("partially_paid");
    expect(orderFinanceStatus([{ status: "paid", amountPaid: "100.00", balanceDue: "0.00" }])).toBe("paid");
  });

  it("calculates P&L and ageing centrally", () => {
    expect(profitAndLoss(["1000.10", "20.20"], ["300.05"])).toEqual({ revenue: "1020.30", expenses: "300.05", netProfit: "720.25" });
    expect(ageingBucket("2026-04-01", new Date("2026-06-21T00:00:00Z"))).toBe("61-90");
  });

  it("keeps finance representatives scoped and migration tables protected by RLS", () => {
    const permissions = permissionsForRoles(["finance_representative"]);
    expect(hasPermission(permissions, "finance.create")).toBe(true);
    expect(hasPermission(permissions, "finance.approve")).toBe(false);
    expect(hasPermission(permissions, "shipping.view")).toBe(false);
    const migration = readFileSync("supabase/migrations/202606210004_phase5_finance.sql", "utf8");
    expect(migration).toContain("alter table public.payment_allocations enable row level security");
    expect(migration).toContain("company_id=public.current_company_id()");
    expect(migration).not.toContain("service_role");
  });

  it("keeps finance employees read-only", () => {
    const permissions = permissionsForRoles(["finance_employee"]);
    expect(hasPermission(permissions, "finance.view")).toBe(true);
    expect(hasPermission(permissions, "finance.create")).toBe(false);
    expect(hasPermission(permissions, "finance.update")).toBe(false);
  });
});
