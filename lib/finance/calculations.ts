const SCALE = 100n;

export function moneyMinor(value: string | number | null | undefined) {
  const text = String(value ?? 0).trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(text)) throw new Error(`Invalid money value: ${text}`);
  const negative = text.startsWith("-");
  const [whole, fraction = ""] = text.replace("-", "").split(".");
  const minor = BigInt(whole) * SCALE + BigInt((fraction + "00").slice(0, 2));
  return negative ? -minor : minor;
}

export function minorMoney(value: bigint) {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const rendered = `${absolute / SCALE}.${String(absolute % SCALE).padStart(2, "0")}`;
  return `${negative ? "-" : ""}${rendered}`;
}

export function invoiceTotals(lines: Array<{ subtotal: string | number; discount: string | number; tax: string | number }>) {
  const subtotal = lines.reduce((sum, line) => sum + moneyMinor(line.subtotal), 0n);
  const discount = lines.reduce((sum, line) => sum + moneyMinor(line.discount), 0n);
  const tax = lines.reduce((sum, line) => sum + moneyMinor(line.tax), 0n);
  if (discount > subtotal) throw new Error("Discount cannot exceed subtotal");
  return { subtotal: minorMoney(subtotal), discountTotal: minorMoney(discount), taxTotal: minorMoney(tax), grandTotal: minorMoney(subtotal - discount + tax) };
}

export function allocationBalance(documentTotal: string | number, allocations: Array<string | number>) {
  const total = moneyMinor(documentTotal);
  const allocated = allocations.reduce((sum, value) => sum + moneyMinor(value), 0n);
  if (allocated > total) throw new Error("Allocations exceed document total");
  return { allocated: minorMoney(allocated), balance: minorMoney(total - allocated), status: allocated === 0n ? "unpaid" : allocated === total ? "paid" : "partially_paid" } as const;
}

export function profitAndLoss(revenue: Array<string | number>, expenses: Array<string | number>) {
  const income = revenue.reduce((sum, value) => sum + moneyMinor(value), 0n);
  const cost = expenses.reduce((sum, value) => sum + moneyMinor(value), 0n);
  return { revenue: minorMoney(income), expenses: minorMoney(cost), netProfit: minorMoney(income - cost) };
}

export function ageingBucket(dueDate: string | null, today = new Date()) {
  if (!dueDate) return "current";
  const due = new Date(`${dueDate}T00:00:00Z`);
  const current = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const days = Math.floor((current.getTime() - due.getTime()) / 86_400_000);
  if (days <= 0) return "current";
  if (days <= 30) return "1-30";
  if (days <= 60) return "31-60";
  if (days <= 90) return "61-90";
  return "90+";
}
