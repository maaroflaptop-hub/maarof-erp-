export function nextInvoiceStatus(status: string, action: "issue" | "cancel" | "void") {
  if (status === "draft" && action === "issue") return "issued";
  if (status === "draft" && action === "cancel") return "cancelled";
  if (["issued", "partially_paid", "paid", "overdue"].includes(status) && action === "void") return "void";
  throw new Error("Invalid invoice transition");
}

export function canCreateInvoiceFromOrder(order: { status: string; financeStatus: string; hasActiveInvoice: boolean }) {
  return ["confirmed", "partially_fulfilled", "fulfilled"].includes(order.status)
    && ["ready", "invoiced", "partially_paid", "paid"].includes(order.financeStatus)
    && !order.hasActiveInvoice;
}

export function orderFinanceStatus(invoices: Array<{ status: string; amountPaid: string | number; balanceDue: string | number }>) {
  const live = invoices.filter((invoice) => !["draft", "void", "cancelled"].includes(invoice.status));
  if (!live.length) return "ready";
  if (live.every((invoice) => moneyMinor(invoice.balanceDue) === 0n)) return "paid";
  if (live.some((invoice) => moneyMinor(invoice.amountPaid) > 0n)) return "partially_paid";
  return "invoiced";
}
import { moneyMinor } from "./calculations";
