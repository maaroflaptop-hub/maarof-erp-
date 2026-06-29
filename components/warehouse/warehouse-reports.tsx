"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Boxes, Download, FileClock, FlaskConical, ListChecks, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { csvDownload, daysToExpiry, effectiveExpiry, expiryStatus, isLowStock, itemAvailable, locationLabel } from "@/lib/warehouse/logic";
import { useWarehouse } from "./warehouse-provider";
import type { InventoryPreset } from "./warehouse-inventory";

type ReportId = "batch" | "expiry" | "low" | "movement" | "quarantine" | "ldl";
type Report = { title: string; description: string; icon: typeof Boxes; headers: string[]; rows: Array<Array<string | number>>; actions?: InventoryPreset[] };

export function ReportsTab({ openInventory }: { openInventory: (preset: InventoryPreset) => void }) {
  const { state } = useWarehouse();
  const [active, setActive] = useState<ReportId>("batch");
  const reports = useMemo<Record<ReportId, Report>>(() => {
    const batchRows = state.batches.map((batch) => { const item = state.items.find((entry) => entry.id === batch.itemId)!; return [item.sku, item.name, batch.lotNumber, locationLabel(state, batch.locationId), batch.availableQty, batch.reservedQty, effectiveExpiry(batch), expiryStatus(batch), batch.qaStatus]; });
    const expiryRows = state.batches.slice().sort((a, b) => effectiveExpiry(a).localeCompare(effectiveExpiry(b))).map((batch) => { const item = state.items.find((entry) => entry.id === batch.itemId)!; return [item.sku, item.name, batch.lotNumber, effectiveExpiry(batch), daysToExpiry(effectiveExpiry(batch)), expiryStatus(batch), batch.availableQty]; });
    const lowItems = state.items.filter((item) => isLowStock(state, item));
    const lowRows = lowItems.map((item) => [item.sku, item.name, item.category, itemAvailable(state, item.id), item.reorderLevel, item.supplier]);
    const movementRows = state.movements.map((movement) => { const item = state.items.find((entry) => entry.id === movement.itemId); const batch = state.batches.find((entry) => entry.id === movement.batchId); return [new Date(movement.at).toLocaleString(), movement.type, item?.sku ?? "—", batch?.lotNumber ?? "—", movement.quantity ?? "—", movement.reference ?? "—", movement.actor, movement.note]; });
    const quarantine = state.batches.filter((batch) => ["pending", "rejected", "blocked"].includes(batch.qaStatus));
    const quarantineRows = quarantine.map((batch) => { const item = state.items.find((entry) => entry.id === batch.itemId)!; return [item.sku, item.name, batch.lotNumber, batch.qaStatus, batch.availableQty, locationLabel(state, batch.locationId), effectiveExpiry(batch)]; });
    const ldl = state.batches.filter((batch) => state.items.find((item) => item.id === batch.itemId)?.testsPerKit);
    const ldlRows = ldl.map((batch) => { const item = state.items.find((entry) => entry.id === batch.itemId)!; return [item.sku, item.name, batch.lotNumber, item.testsPerKit ?? 0, batch.remainingTests ?? batch.availableQty * (item.testsPerKit ?? 0), batch.openedDate ?? "Unopened", batch.postOpeningExpiryDate ?? "—", item.compatibleAnalyzer ?? "—"]; });
    return {
      batch: { title: "Batch-wise stock report", description: "Complete item, lot, location, balance, expiry and QA traceability.", icon: Boxes, headers: ["SKU", "Item", "Lot", "Location", "Available", "Reserved", "Expiry", "Expiry status", "QA status"], rows: batchRows, actions: state.batches.map((batch) => ({ batchId: batch.id })) },
      expiry: { title: "Expiry report", description: "30 / 60 / 90 / 180-day shelf-life planning view.", icon: FileClock, headers: ["SKU", "Item", "Lot", "Effective expiry", "Days left", "Status", "Available"], rows: expiryRows, actions: state.batches.slice().sort((a, b) => effectiveExpiry(a).localeCompare(effectiveExpiry(b))).map((batch) => ({ batchId: batch.id })) },
      low: { title: "Low-stock report", description: "Dispatchable availability below the item reorder level.", icon: AlertTriangle, headers: ["SKU", "Item", "Category", "Available", "Reorder level", "Supplier"], rows: lowRows, actions: lowItems.map((item) => ({ itemId: item.id, stock: "low" })) },
      movement: { title: "Item movement ledger", description: "Receiving, transfers, QA decisions, reservations, dispatches and adjustments.", icon: ListChecks, headers: ["Date", "Movement", "SKU", "Lot", "Quantity", "Reference", "Actor", "Notes"], rows: movementRows },
      quarantine: { title: "Quarantine / blocked stock", description: "Pending, rejected and administratively blocked inventory.", icon: ShieldAlert, headers: ["SKU", "Item", "Lot", "QA status", "Available", "Location", "Expiry"], rows: quarantineRows, actions: quarantine.map((batch) => ({ batchId: batch.id })) },
      ldl: { title: "LDL reagent usage", description: "Tests per kit, remaining usable tests and post-opening shelf life.", icon: FlaskConical, headers: ["SKU", "Item", "Lot", "Tests / kit", "Remaining tests", "Opened date", "Post-open expiry", "Analyzer"], rows: ldlRows, actions: ldl.map((batch) => ({ batchId: batch.id })) },
    };
  }, [state]);
  const report = reports[active];

  function download(id: ReportId) { const selected = reports[id]; csvDownload(`warehouse-${id}-report.csv`, selected.headers, selected.rows); }

  return <div className="space-y-5">
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{(Object.entries(reports) as Array<[ReportId, Report]>).map(([id, entry]) => <Card key={id} className={`p-5 transition ${active === id ? "border-primary/40 ring-2 ring-primary/10" : ""}`}><div className="flex items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-primary"><entry.icon /></span><div><h2 className="text-sm font-semibold">{entry.title}</h2><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{entry.description}</p></div></div><div className="mt-4 flex gap-2"><Button size="sm" variant="outline" onClick={() => setActive(id)}>Preview</Button><Button size="sm" onClick={() => download(id)}><Download />Export CSV</Button></div></Card>)}</div>
    <Card className="overflow-hidden"><div className="flex items-center justify-between border-b px-5 py-4"><div><h2 className="font-display font-semibold">{report.title}</h2><p className="mt-1 text-xs text-muted-foreground">{report.rows.length} rows · click a traceable row to open inventory</p></div><Button size="sm" variant="outline" onClick={() => download(active)}><Download />Download CSV</Button></div><div className="overflow-x-auto"><table className="w-full min-w-[860px] text-left text-xs"><thead className="bg-muted/50 text-[10px] uppercase tracking-wide text-muted-foreground"><tr>{report.headers.map((header) => <th key={header} className="px-4 py-3">{header}</th>)}{report.actions && <th className="px-4 py-3" />}</tr></thead><tbody className="divide-y">{report.rows.map((row, index) => <tr key={`${active}-${index}`} className="hover:bg-muted/20">{row.map((cell, cellIndex) => <td key={cellIndex} className="max-w-64 px-4 py-3 first:font-semibold">{cell}</td>)}{report.actions && <td className="px-4 py-3"><button aria-label="Open inventory record" onClick={() => openInventory(report.actions![index])} className="rounded-lg p-2 text-primary hover:bg-secondary"><ArrowRight className="size-4" /></button></td>}</tr>)}</tbody></table>{!report.rows.length && <p className="p-10 text-center text-xs text-muted-foreground">No rows in this report.</p>}</div></Card>
  </div>;
}

