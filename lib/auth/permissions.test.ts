import { describe, expect, it } from "vitest";
import { canManageAccessUsers, canReviewQuotationCosting, canSubmitQuotationCosting, canViewQuotationCosting, hasPermission, permissionsForRoles } from "./permissions";

describe("RBAC permissions", () => {
  it("allows a module manager to perform module actions", () => expect(hasPermission(["finance.manage"], "finance.approve")).toBe(true));
  it("does not allow permissions across modules", () => expect(hasPermission(["sales.manage"], "finance.view")).toBe(false));
  it("allows the wildcard role", () => expect(hasPermission(["*"], "admin.manage")).toBe(true));
  it("deduplicates combined role permissions", () => {
    const permissions = permissionsForRoles(["employee", "operations"]);
    expect(permissions.filter((permission) => permission === "dashboard.view")).toHaveLength(1);
  });

  it("limits managers to HR read, request, approval, and export actions", () => {
    const permissions = permissionsForRoles(["manager"]);
    expect(hasPermission(permissions, "hr.view")).toBe(true);
    expect(hasPermission(permissions, "hr.approve")).toBe(true);
    expect(hasPermission(permissions, "hr.manage")).toBe(false);
  });

  it("keeps sales department roles out of other department modules", () => {
    for (const role of ["sales_representative", "sales_manager", "sales_hod"]) {
      const permissions = permissionsForRoles([role]);
      expect(hasPermission(permissions, "sales.view")).toBe(true);
      expect(hasPermission(permissions, "hr.view")).toBe(false);
      expect(hasPermission(permissions, "finance.view")).toBe(false);
      expect(hasPermission(permissions, "shipping.view")).toBe(false);
      expect(hasPermission(permissions, "reports.view")).toBe(false);
    }
  });

  it("limits access user management to administrators and super admins", () => {
    expect(canManageAccessUsers({ roles: ["admin"] })).toBe(true);
    expect(canManageAccessUsers({ roles: ["super_admin"] })).toBe(true);
    expect(canManageAccessUsers({ roles: ["finance_manager"] })).toBe(false);
  });

  it("models the finance department hierarchy", () => {
    const hod = permissionsForRoles(["finance_hod"]);
    const manager = permissionsForRoles(["finance_manager"]);
    const representative = permissionsForRoles(["finance_representative"]);
    const employee = permissionsForRoles(["finance_employee"]);

    expect(hasPermission(hod, "finance.manage")).toBe(true);
    expect(hasPermission(hod, "finance.approve")).toBe(true);
    expect(hasPermission(hod, "finance.export")).toBe(true);
    expect(hasPermission(manager, "finance.approve")).toBe(true);
    expect(hasPermission(manager, "finance.export")).toBe(true);
    expect(hasPermission(manager, "admin.manage")).toBe(false);
    expect(hasPermission(manager, "finance.manage")).toBe(false);
    expect(hasPermission(representative, "finance.create")).toBe(true);
    expect(hasPermission(representative, "finance.update")).toBe(true);
    expect(hasPermission(representative, "finance.approve")).toBe(false);
    expect(hasPermission(representative, "finance.manage")).toBe(false);
    expect(hasPermission(employee, "finance.view")).toBe(true);
    expect(hasPermission(employee, "finance.create")).toBe(false);
    expect(hasPermission(employee, "finance.export")).toBe(false);
  });

  it("does not grant active permissions to old finance roles", () => {
    expect(permissionsForRoles(["finance_admin"])).toEqual([]);
    expect(permissionsForRoles(["finance_staff"])).toEqual([]);
  });

  it("keeps quotation costing visible to commercial and finance approvers", () => {
    expect(canViewQuotationCosting(permissionsForRoles(["sales_manager"]))).toBe(true);
    expect(canViewQuotationCosting(permissionsForRoles(["finance_manager"]))).toBe(true);
    expect(canSubmitQuotationCosting(permissionsForRoles(["sales_representative"]))).toBe(true);
    expect(canReviewQuotationCosting(permissionsForRoles(["finance_manager"]))).toBe(true);
    expect(canReviewQuotationCosting(permissionsForRoles(["sales_representative"]))).toBe(false);
  });
});
