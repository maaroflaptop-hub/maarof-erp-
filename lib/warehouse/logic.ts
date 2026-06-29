import type { ExpiryStatus, WarehouseBatch, WarehouseItem, WarehouseState } from "./types";

const DAY = 86_400_000;

export function addDays(date: Date, days: number) {
  const value = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days));
  return value.toISOString().slice(0, 10);
}

export function daysToExpiry(expiryDate: string, today = new Date()) {
  const expiry = Date.parse(`${expiryDate}T00:00:00Z`);
  const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.ceil((expiry - start) / DAY);
}

export function effectiveExpiry(batch: WarehouseBatch) {
  if (batch.postOpeningExpiryDate && batch.postOpeningExpiryDate < batch.expiryDate) return batch.postOpeningExpiryDate;
  return batch.expiryDate;
}

export function expiryStatus(batch: Pick<WarehouseBatch, "expiryDate" | "postOpeningExpiryDate">, today = new Date()): ExpiryStatus {
  const days = daysToExpiry(batch.postOpeningExpiryDate && batch.postOpeningExpiryDate < batch.expiryDate ? batch.postOpeningExpiryDate : batch.expiryDate, today);
  if (days <= 0) return "expired";
  if (days <= 30) return "critical";
  if (days <= 90) return "near_expiry";
  if (days <= 180) return "watch";
  return "normal";
}

export function isDispatchable(batch: WarehouseBatch, today = new Date()) {
  return batch.qaStatus === "approved" && batch.availableQty > 0 && expiryStatus(batch, today) !== "expired";
}

export function itemAvailable(state: WarehouseState, itemId: string, today = new Date()) {
  return state.batches.filter((batch) => batch.itemId === itemId && isDispatchable(batch, today)).reduce((total, batch) => total + batch.availableQty, 0);
}

export function isLowStock(state: WarehouseState, item: WarehouseItem, today = new Date()) {
  return itemAvailable(state, item.id, today) < item.reorderLevel;
}

export function fefoBatches(state: WarehouseState, itemId: string, today = new Date()) {
  return state.batches
    .filter((batch) => batch.itemId === itemId && isDispatchable(batch, today))
    .sort((a, b) => effectiveExpiry(a).localeCompare(effectiveExpiry(b)) || a.lotNumber.localeCompare(b.lotNumber));
}

export function allocateFefo(state: WarehouseState, itemId: string, quantity: number, today = new Date()) {
  if (!Number.isInteger(quantity) || quantity <= 0) throw new Error("Quantity must be a positive whole number");
  let remaining = quantity;
  const allocations: Array<{ batchId: string; quantity: number; requiresApproval: boolean }> = [];
  for (const batch of fefoBatches(state, itemId, today)) {
    if (!remaining) break;
    const allocated = Math.min(batch.availableQty, remaining);
    allocations.push({ batchId: batch.id, quantity: allocated, requiresApproval: expiryStatus(batch, today) === "critical" });
    remaining -= allocated;
  }
  if (remaining > 0) throw new Error("Insufficient approved, unexpired stock");
  return allocations;
}

export function locationLabel(state: WarehouseState, locationId: string) {
  const location = state.locations.find((entry) => entry.id === locationId);
  const warehouse = state.warehouses.find((entry) => entry.id === location?.warehouseId);
  return location ? `${warehouse?.code ?? "WH"} / ${location.zone}-${location.rack}-${location.shelf}-${location.bin}` : "Unknown";
}

export function csvDownload(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
  const csv = [headers, ...rows].map((row) => row.map(escape).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = filename; anchor.click();
  URL.revokeObjectURL(url);
}

