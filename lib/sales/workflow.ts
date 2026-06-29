export function canConvertQuotation(status: string, hasCustomer: boolean, alreadyConverted: boolean) {
  return status === "accepted" && hasCustomer && !alreadyConverted;
}

export function confirmedOrderHandoff(requiresShipping: boolean) {
  return {
    status: "confirmed" as const,
    financeStatus: "ready" as const,
    shippingStatus: requiresShipping ? "ready" as const : "not_required" as const,
    events: requiresShipping ? ["confirmed", "finance_handoff", "shipping_handoff"] : ["confirmed", "finance_handoff"],
  };
}

