import { addDays } from "./logic";
import type { QAStatus, WarehouseState } from "./types";

export const WAREHOUSE_STORAGE_KEY = "kaashify-warehouse-demo-v2";

export function createWarehouseSeed(today = new Date()): WarehouseState {
  const date = (offset: number) => addDays(today, offset);
  const warehouses = [
    { id: "wh-main", code: "DOH-M", name: "Doha Medical Distribution Centre", temperatureZone: "Ambient / Cold" },
    { id: "wh-clinic", code: "CLN-1", name: "West Bay Clinic Store", temperatureZone: "Ambient" },
  ];
  const locations = [
    { id: "loc-ambient-a1", warehouseId: "wh-main", zone: "AMB", rack: "A", shelf: "01", bin: "01" },
    { id: "loc-ambient-a2", warehouseId: "wh-main", zone: "AMB", rack: "A", shelf: "02", bin: "03" },
    { id: "loc-cold-c1", warehouseId: "wh-main", zone: "COLD", rack: "C", shelf: "01", bin: "02" },
    { id: "loc-qa-q1", warehouseId: "wh-main", zone: "QA", rack: "Q", shelf: "01", bin: "01" },
    { id: "loc-block-b1", warehouseId: "wh-main", zone: "BLOCK", rack: "B", shelf: "01", bin: "01" },
    { id: "loc-clinic-s1", warehouseId: "wh-clinic", zone: "STORE", rack: "S", shelf: "01", bin: "01" },
  ];
  const items = [
    { id: "item-ldl", sku: "LDL-RGT-100", name: "Direct LDL Reagent Kit 100T", category: "LDL reagent kits", supplier: "DiaSys Diagnostic Systems", unit: "kit", storageCondition: "2–8°C", reorderLevel: 18, unitCost: 460, testsPerKit: 100, compatibleAnalyzer: "Respons 920" },
    { id: "item-cal", sku: "LDL-CAL-06", name: "Lipid Multi Calibrator", category: "Calibrators", supplier: "Randox Laboratories", unit: "vial", storageCondition: "2–8°C", reorderLevel: 10, unitCost: 125 },
    { id: "item-qc", sku: "LIP-QC-2L", name: "Lipid Quality Control Level 2", category: "QC materials", supplier: "Bio-Rad", unit: "vial", storageCondition: "2–8°C", reorderLevel: 12, unitCost: 96 },
    { id: "item-cuv", sku: "CUV-OPT-500", name: "Optical Cuvettes 500 Pack", category: "Cuvettes", supplier: "Medline Scientific", unit: "pack", storageCondition: "15–25°C", reorderLevel: 8, unitCost: 72 },
    { id: "item-cups", sku: "SMP-CUP-1K", name: "Analyzer Sample Cups 1000", category: "Sample cups", supplier: "Greiner Bio-One", unit: "case", storageCondition: "15–25°C", reorderLevel: 10, unitCost: 88 },
    { id: "item-tips", sku: "PIP-TIP-200", name: "Filtered Pipette Tips 200µL", category: "Pipette tips", supplier: "Eppendorf", unit: "rack", storageCondition: "15–25°C", reorderLevel: 25, unitCost: 34 },
    { id: "item-clean", sku: "ANZ-CLN-01", name: "Analyzer Cleaning Solution", category: "Cleaning solution", supplier: "DiaSys Diagnostic Systems", unit: "bottle", storageCondition: "15–25°C", reorderLevel: 15, unitCost: 42 },
    { id: "item-device", sku: "ANZ-RESP-920", name: "Respons 920 Chemistry Analyzer", category: "Medical devices", supplier: "DiaSys Diagnostic Systems", unit: "unit", storageCondition: "15–30°C", reorderLevel: 2, unitCost: 28500 },
    { id: "item-reagent", sku: "CRP-RGT-50", name: "CRP Diagnostic Reagent 50T", category: "Diagnostic reagents", supplier: "Roche Diagnostics", unit: "kit", storageCondition: "2–8°C", reorderLevel: 14, unitCost: 315, testsPerKit: 50, compatibleAnalyzer: "Cobas c 311" },
  ];
  const batch = (id: string, itemId: string, lot: string, expiresIn: number, qty: number, locationId: string, qaStatus: QAStatus = "approved", extra = {}) => ({
    id, itemId, lotNumber: lot, internalBatch: `KFY-${lot}`, manufactureDate: date(-120), expiryDate: date(expiresIn), receivedQty: qty, availableQty: qty, reservedQty: 0, damagedQty: 0,
    warehouseId: locations.find((location) => location.id === locationId)!.warehouseId, locationId, qaStatus, storageTemperature: locationId.includes("cold") || itemId.includes("ldl") || itemId.includes("cal") || itemId.includes("qc") || itemId.includes("reagent") ? "2–8°C" : "15–25°C", documents: ["Certificate of analysis"], ...extra,
  });
  const batches = [
    batch("bat-ldl-30", "item-ldl", "LDL24031", 30, 6, "loc-cold-c1", "approved", { openedDate: date(-5), postOpeningExpiryDate: date(20), remainingTests: 420 }),
    batch("bat-ldl-90", "item-ldl", "LDL24058", 90, 24, "loc-cold-c1", "approved", { remainingTests: 2400 }),
    batch("bat-ldl-365", "item-ldl", "LDL25004", 365, 36, "loc-cold-c1", "approved", { remainingTests: 3600 }),
    batch("bat-cal-60", "item-cal", "CAL24019", 60, 8, "loc-cold-c1"),
    batch("bat-qc-180", "item-qc", "QC24088", 180, 20, "loc-cold-c1"),
    batch("bat-cuv-400", "item-cuv", "CUV25111", 400, 18, "loc-ambient-a1"),
    batch("bat-cups-150", "item-cups", "CUP24071", 150, 7, "loc-ambient-a1"),
    batch("bat-tips-75", "item-tips", "TIP24055", 75, 16, "loc-ambient-a2"),
    batch("bat-clean-exp", "item-clean", "CLN23018", -10, 4, "loc-block-b1", "blocked"),
    batch("bat-clean-300", "item-clean", "CLN25002", 300, 30, "loc-ambient-a2"),
    batch("bat-device", "item-device", "DEV25003", 730, 1, "loc-ambient-a1"),
    batch("bat-crp-qa", "item-reagent", "CRP25017", 210, 14, "loc-qa-q1", "pending"),
    batch("bat-crp-rej", "item-reagent", "CRP24009", 45, 3, "loc-block-b1", "rejected"),
  ];
  batches[1].reservedQty = 3;
  const now = today.toISOString();
  const movements = [
    { id: "mov-5", type: "received" as const, at: addDays(today, -1) + "T08:15:00.000Z", itemId: "item-reagent", batchId: "bat-crp-qa", quantity: 14, toLocationId: "loc-qa-q1", reference: "GRN-250621", actor: "Nadia Rahman", note: "Received against supplier delivery; QA hold applied" },
    { id: "mov-4", type: "dispatch" as const, at: addDays(today, -2) + "T13:40:00.000Z", itemId: "item-ldl", batchId: "bat-ldl-30", quantity: 2, fromLocationId: "loc-cold-c1", reference: "SO-250184", actor: "Omar Ali", note: "FEFO dispatch to Al Ahli Hospital" },
    { id: "mov-3", type: "qa_approved" as const, at: addDays(today, -3) + "T10:20:00.000Z", itemId: "item-qc", batchId: "bat-qc-180", quantity: 20, toLocationId: "loc-cold-c1", actor: "Dr. Lina Kareem", note: "CoA and temperature log verified" },
    { id: "mov-2", type: "transfer" as const, at: addDays(today, -4) + "T15:05:00.000Z", itemId: "item-cups", batchId: "bat-cups-150", quantity: 3, fromLocationId: "loc-ambient-a2", toLocationId: "loc-ambient-a1", actor: "Omar Ali", note: "Replenished fast-pick bin" },
    { id: "mov-1", type: "reset" as const, at: now, actor: "Demo system", note: "Warehouse demonstration dataset initialized" },
  ];
  const salesOrders = [
    { id: "so-1", number: "SO-250184", customer: "Al Ahli Hospital", itemIds: ["item-ldl", "item-cal", "item-cuv"] },
    { id: "so-2", number: "SO-250192", customer: "Doha Diagnostic Centre", itemIds: ["item-ldl", "item-qc", "item-tips"] },
    { id: "so-3", number: "SO-250201", customer: "West Bay Medical Center", itemIds: ["item-reagent", "item-cups", "item-clean"] },
  ];
  return { version: 1, warehouses, locations, items, batches, movements, salesOrders };
}
