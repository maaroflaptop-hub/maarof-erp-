"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDownUp, PackageCheck, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { daysToExpiry, effectiveExpiry, expiryStatus, isLowStock, locationLabel } from "@/lib/warehouse/logic";
import type { QAStatus } from "@/lib/warehouse/types";
import { useWarehouse } from "./warehouse-provider";
import { DaysLeft, EmptyState, ExpiryBadge, QaBadge, control } from "./warehouse-shared";

export type InventoryPreset = { search?: string; category?: string; warehouse?: string; qa?: QAStatus | ""; expiry?: string; stock?: string; itemId?: string; batchId?: string };

export function InventoryTab({ preset, onPresetChange, openDispatch }: { preset: InventoryPreset; onPresetChange: (value: InventoryPreset) => void; openDispatch: (itemId: string) => void }) {
  const { state, update } = useWarehouse();
  const [filters, setFilters] = useState<InventoryPreset>(preset);
  const [sort, setSort] = useState("expiry");
  const [page, setPage] = useState(1);
  useEffect(() => { setFilters(preset); setPage(1); }, [preset]);

  const rows = useMemo(() => state.batches.map((batch) => ({ batch, item: state.items.find((item) => item.id === batch.itemId)! })).filter(({ batch, item }) => {
    const text = `${item.sku} ${item.name} ${item.category} ${batch.lotNumber} ${batch.internalBatch}`.toLowerCase();
    const stock = stockStatus(state, batch.id);
    return (!filters.search || text.includes(filters.search.toLowerCase())) && (!filters.category || item.category === filters.category) && (!filters.warehouse || batch.warehouseId === filters.warehouse) && (!filters.qa || batch.qaStatus === filters.qa) && (!filters.expiry || expiryStatus(batch) === filters.expiry) && (!filters.stock || stock === filters.stock) && (!filters.itemId || batch.itemId === filters.itemId) && (!filters.batchId || batch.id === filters.batchId);
  }).sort((a, b) => sort === "item" ? a.item.name.localeCompare(b.item.name) : sort === "available" ? b.batch.availableQty - a.batch.availableQty : effectiveExpiry(a.batch).localeCompare(effectiveExpiry(b.batch))), [state, filters, sort]);
  const pageSize = 8;
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const visible = rows.slice((page - 1) * pageSize, page * pageSize);
  const categories = [...new Set(state.items.map((item) => item.category))].sort();

  function setFilter(name: keyof InventoryPreset, value: string) { const next = { ...filters, [name]: value, itemId: name === "itemId" ? value : filters.itemId, batchId: name === "batchId" ? value : filters.batchId }; setFilters(next); onPresetChange(next); setPage(1); }
  function clear() { setFilters({}); onPresetChange({}); setPage(1); }
  function adjust(batchId: string) {
    const batch = state.batches.find((entry) => entry.id === batchId)!;
    const raw = window.prompt(`Set available quantity for batch ${batch.lotNumber}:`, String(batch.availableQty));
    if (raw === null) return;
    const quantity = Number(raw);
    if (!Number.isInteger(quantity) || quantity < 0) return toast.error("Enter a whole quantity of zero or more");
    update((current) => ({ ...current, batches: current.batches.map((entry) => entry.id === batchId ? { ...entry, availableQty: quantity } : entry), movements: [{ id: crypto.randomUUID(), type: "adjusted", at: new Date().toISOString(), itemId: batch.itemId, batchId, quantity: quantity - batch.availableQty, actor: "Warehouse Manager", note: `Available stock adjusted from ${batch.availableQty} to ${quantity}` }, ...current.movements] }));
    toast.success("Stock adjustment recorded");
  }

  return <div className="space-y-4">
    <Card className="p-4"><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[1.5fr_repeat(5,1fr)_auto]">
      <label className="relative"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" /><input className={`${control} pl-9`} placeholder="Search SKU, item, lot…" value={filters.search || ""} onChange={(event) => setFilter("search", event.target.value)} /></label>
      <select className={control} value={filters.category || ""} onChange={(event) => setFilter("category", event.target.value)}><option value="">All categories</option>{categories.map((category) => <option key={category}>{category}</option>)}</select>
      <select className={control} value={filters.warehouse || ""} onChange={(event) => setFilter("warehouse", event.target.value)}><option value="">All warehouses</option>{state.warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.code}</option>)}</select>
      <select className={control} value={filters.qa || ""} onChange={(event) => setFilter("qa", event.target.value)}><option value="">All QA</option><option value="approved">Approved</option><option value="pending">Pending</option><option value="rejected">Rejected</option><option value="blocked">Blocked</option></select>
      <select className={control} value={filters.expiry || ""} onChange={(event) => setFilter("expiry", event.target.value)}><option value="">All expiry</option><option value="normal">Normal</option><option value="watch">Watch</option><option value="near_expiry">Near expiry</option><option value="critical">Critical</option><option value="expired">Expired</option></select>
      <select className={control} value={filters.stock || ""} onChange={(event) => setFilter("stock", event.target.value)}><option value="">All stock</option><option value="available">Available</option><option value="low">Low stock</option><option value="quarantine">Quarantine</option><option value="blocked">Blocked</option></select>
      <Button variant="outline" onClick={clear}><RotateCcw />Clear</Button>
    </div></Card>
    <Card className="overflow-hidden"><div className="flex items-center justify-between border-b px-5 py-3"><div><h2 className="font-display font-semibold">Batch inventory</h2><p className="mt-1 text-xs text-muted-foreground">{rows.length} matching batches · live local demo data</p></div><label className="flex items-center gap-2 text-xs text-muted-foreground"><ArrowDownUp className="size-4" /><select className="h-8 rounded-lg border bg-background px-2" value={sort} onChange={(event) => setSort(event.target.value)}><option value="expiry">Expiry first</option><option value="item">Item name</option><option value="available">Available qty</option></select></label></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[1180px] text-left text-sm"><thead className="bg-muted/50 text-[11px] uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-3">SKU</th><th className="px-4 py-3">Item</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Batch / Lot</th><th className="px-4 py-3">Location</th><th className="px-4 py-3">Available</th><th className="px-4 py-3">Reserved</th><th className="px-4 py-3">Expiry date</th><th className="px-4 py-3">Days left</th><th className="px-4 py-3">QA status</th><th className="px-4 py-3">Stock status</th><th className="px-4 py-3">Actions</th></tr></thead><tbody className="divide-y">{visible.map(({ batch, item }) => { const status = stockStatus(state, batch.id); return <tr key={batch.id} className="hover:bg-muted/20"><td className="px-4 py-3 font-mono text-xs font-semibold text-primary">{item.sku}</td><td className="px-4 py-3"><p className="max-w-48 font-semibold">{item.name}</p>{item.testsPerKit && <p className="mt-1 text-[10px] text-muted-foreground">{batch.remainingTests ?? batch.availableQty * item.testsPerKit} usable tests</p>}</td><td className="px-4 py-3 text-xs">{item.category}</td><td className="px-4 py-3"><p className="font-semibold">{batch.lotNumber}</p><p className="text-[10px] text-muted-foreground">{batch.internalBatch}</p></td><td className="px-4 py-3 max-w-44 text-xs">{locationLabel(state, batch.locationId)}</td><td className="px-4 py-3 font-semibold">{batch.availableQty}</td><td className="px-4 py-3">{batch.reservedQty}</td><td className="px-4 py-3 text-xs">{effectiveExpiry(batch)}</td><td className="px-4 py-3 text-xs"><DaysLeft batch={batch} /></td><td className="px-4 py-3"><QaBadge status={batch.qaStatus} /></td><td className="px-4 py-3"><StockBadge status={status} batch={batch} /></td><td className="px-4 py-3"><div className="flex gap-1"><Button size="sm" variant="outline" onClick={() => openDispatch(item.id)} disabled={status === "blocked" || status === "quarantine"}><PackageCheck />Pick</Button><Button size="sm" variant="ghost" onClick={() => adjust(batch.id)}><SlidersHorizontal />Adjust</Button></div></td></tr>; })}</tbody></table>{!visible.length && <EmptyState title="No inventory found" description="Clear or change filters to see more batches." />}</div>
      <div className="flex items-center justify-between border-t px-5 py-3 text-xs text-muted-foreground"><span>Page {page} of {pages}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button><Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>Next</Button></div></div>
    </Card>
  </div>;
}

function stockStatus(state: ReturnType<typeof useWarehouse>["state"], batchId: string) {
  const batch = state.batches.find((entry) => entry.id === batchId)!;
  const item = state.items.find((entry) => entry.id === batch.itemId)!;
  if (expiryStatus(batch) === "expired" || ["rejected", "blocked"].includes(batch.qaStatus)) return "blocked";
  if (batch.qaStatus === "pending") return "quarantine";
  if (isLowStock(state, item)) return "low";
  return "available";
}

function StockBadge({ status, batch }: { status: string; batch: Parameters<typeof ExpiryBadge>[0]["batch"] }) {
  if (status === "blocked") return <Badge variant="danger">blocked</Badge>;
  if (status === "quarantine") return <Badge variant="warning">quarantine</Badge>;
  if (status === "low") return <Badge variant="danger">low stock</Badge>;
  return <ExpiryBadge batch={batch} />;
}

