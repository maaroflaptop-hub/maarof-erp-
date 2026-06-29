import { describe,expect,it } from "vitest";
import { hasPermission,permissionsForRoles } from "../auth/permissions";
import { calculateCommercialDocument } from "./calculations";
import { canConvertQuotation,confirmedOrderHandoff } from "./workflow";

describe("sales calculations",()=>{
  it("calculates discount, tax, and margin with decimal-safe minor units",()=>{
    const result=calculateCommercialDocument([{quantity:"2.5",unitPrice:"100.00",discountType:"percent",discountValue:"10",taxRate:"5",estimatedUnitCost:"60"}]);
    expect(result).toMatchObject({subtotal:250,discountTotal:25,taxTotal:11.25,grandTotal:236.25,estimatedCost:150,grossProfit:75,grossMargin:33.333});
  });
  it("rejects discounts larger than the line subtotal",()=>expect(()=>calculateCommercialDocument([{quantity:1,unitPrice:10,discountType:"fixed",discountValue:11}])).toThrow());
});

describe("sales workflow",()=>{
  it("allows conversion only for an accepted, linked, unconverted quotation",()=>{expect(canConvertQuotation("accepted",true,false)).toBe(true);expect(canConvertQuotation("sent",true,false)).toBe(false);expect(canConvertQuotation("accepted",false,false)).toBe(false);expect(canConvertQuotation("accepted",true,true)).toBe(false)});
  it("opens Finance and Shipping only when fulfilment is required",()=>{expect(confirmedOrderHandoff(true)).toMatchObject({financeStatus:"ready",shippingStatus:"ready"});expect(confirmedOrderHandoff(false)).toMatchObject({financeStatus:"ready",shippingStatus:"not_required"})});
  it("does not grant approval or margin management to representatives",()=>{const permissions=permissionsForRoles(["sales_representative"]);expect(hasPermission(permissions,"sales.create")).toBe(true);expect(hasPermission(permissions,"sales.approve")).toBe(false);expect(hasPermission(permissions,"sales.manage")).toBe(false)});
});
