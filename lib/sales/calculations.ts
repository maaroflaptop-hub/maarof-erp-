export type CommercialLine = {
  quantity: string | number;
  unitPrice: string | number;
  discountType?: "percent" | "fixed" | null;
  discountValue?: string | number;
  taxRate?: string | number;
  estimatedUnitCost?: string | number | null;
};

const ZERO = BigInt(0);
const HUNDRED = BigInt(100);
const THOUSAND = BigInt(1000);
const HUNDRED_THOUSAND = BigInt(100000);
const POW10 = [1, 10, 100, 1000, 10000, 100000, 1000000].map(BigInt);

function decimal(value: string | number | null | undefined, scale: number) {
  const text = String(value ?? 0).trim();
  if (!/^-?\d+(\.\d+)?$/.test(text)) throw new Error(`Invalid decimal: ${text}`);
  const negative = text.startsWith("-");
  const [whole, fraction = ""] = text.replace("-", "").split(".");
  const units = BigInt(whole) * POW10[scale] + BigInt((fraction + "0".repeat(scale)).slice(0, scale));
  return negative ? -units : units;
}

function roundDiv(value: bigint, divisor: bigint) {
  return (value + divisor / BigInt(2)) / divisor;
}

function money(cents: bigint) {
  return Number(cents) / 100;
}

export function calculateCommercialLine(line: CommercialLine) {
  const quantity = decimal(line.quantity, 3);
  const unitPrice = decimal(line.unitPrice, 2);
  if (quantity <= ZERO || unitPrice < ZERO) throw new Error("Quantity and unit price must be valid");
  const subtotal = roundDiv(quantity * unitPrice, THOUSAND);
  let discount = ZERO;
  if (line.discountType === "percent") {
    const rate = decimal(line.discountValue, 3);
    if (rate < ZERO || rate > HUNDRED_THOUSAND) throw new Error("Percentage discount must be between 0 and 100");
    discount = roundDiv(subtotal * rate, HUNDRED_THOUSAND);
  } else if (line.discountType === "fixed") discount = decimal(line.discountValue, 2);
  if (discount < ZERO || discount > subtotal) throw new Error("Discount cannot exceed subtotal");
  const net = subtotal - discount;
  const taxRate = decimal(line.taxRate, 3);
  if (taxRate < ZERO || taxRate > HUNDRED_THOUSAND) throw new Error("Tax rate must be between 0 and 100");
  const tax = roundDiv(net * taxRate, HUNDRED_THOUSAND);
  const estimatedCost = line.estimatedUnitCost === null || line.estimatedUnitCost === undefined || line.estimatedUnitCost === ""
    ? null : roundDiv(quantity * decimal(line.estimatedUnitCost, 2), THOUSAND);
  const margin = estimatedCost === null ? null : net - estimatedCost;
  const marginPercent = margin === null || net === ZERO ? null : Number(roundDiv(margin * HUNDRED_THOUSAND, net)) / 1000;
  return { subtotal: money(subtotal), discount: money(discount), tax: money(tax), total: money(net + tax), estimatedCost: estimatedCost === null ? null : money(estimatedCost), margin: margin === null ? null : money(margin), marginPercent };
}

export function calculateCommercialDocument(lines: CommercialLine[]) {
  const calculated = lines.map(calculateCommercialLine);
  const sum = (key: "subtotal" | "discount" | "tax" | "total") => calculated.reduce((total, line) => total + Math.round(line[key] * 100), 0) / 100;
  const estimatedCost = calculated.reduce((total, line) => total + Math.round((line.estimatedCost || 0) * 100), 0) / 100;
  const netSelling = sum("subtotal") - sum("discount");
  const grossProfit = Math.round((netSelling - estimatedCost) * 100) / 100;
  return { lines: calculated, subtotal: sum("subtotal"), discountTotal: sum("discount"), taxTotal: sum("tax"), grandTotal: sum("total"), estimatedCost, grossProfit, grossMargin: netSelling ? Math.round(grossProfit / netSelling * 100000) / 1000 : 0 };
}
