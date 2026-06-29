"use client";

import { AlertTriangle, ArrowRight, Banknote, Boxes, Clock3, PackageSearch, ShieldAlert, ThermometerSnowflake } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/utils";
import { expiryStatus, isDispatchable, isLowStock, itemAvailable, locationLabel } from "@/lib/warehouse/logic";
import { useWarehouse } from "./warehouse-provider";
import { ExpiryBadge } from "./warehouse-shared";
import type { InventoryPreset } from "./warehouse-inventory";

export function DashboardTab({ openInventory }: { openInventory: (preset: InventoryPreset) => void }) {
  const { state } = useWarehouse();
  const totalValue = state.batches.reduce((total, batch) => total + (batch.availableQty + batch.reservedQty) * (state.items.find((item) => item.id === batch.itemId)?.unitCost ?? 0), 0);
  const available = state.batches.filter((batch) => isDispatchable(batch)).reduce((total, batch) => total + batch.availableQty, 0);
  const lowItems = state.items.filter((item) => isLowStock(state, item));
  const near = state.batches.filter((batch) => ["near_expiry", "critical"].includes(expiryStatus(batch)) && batch.availableQty > 0);
  const blocked = state.batches.filter((batch) => expiryStatus(batch) === "expired" || ["rejected", "blocked"].includes(batch.qaStatus));
  const quarantineQty = state.batches.filter((batch) => batch.qaStatus === "pending").reduce((total, batch) => total + batch.availableQty, 0);
  const cards = [
    { title: "Total stock value", value: formatMoney(totalValue), icon: Banknote },
    { title: "Available stock", value: `${available.toLocaleString()} units`, icon: Boxes },
    { title: "Low stock items", value: lowItems.length, icon: PackageSearch, action: () => openInventory({ stock: "low" }), alert: true },
    { title: "Near expiry", value: near.length, icon: Clock3, action: () => openInventory({ expiry: "near_expiry" }), alert: true },
    { title: "Expired / blocked", value: blocked.length, icon: ShieldAlert, action: () => openInventory({ stock: "blocked" }), danger: true },
    { title: "Quarantine stock", value: `${quarantineQty} units`, icon: ThermometerSnowflake, action: () => openInventory({ qa: "pending" }) },
  ];
  const categories = [...new Set(state.items.map((item) => item.category))].map((category) => ({ category, quantity: state.items.filter((item) => item.category === category).reduce((sum, item) => sum + itemAvailable(state, item.id), 0) })).sort((a, b) => b.quantity - a.quantity);
  const maxCategory = Math.max(1, ...categories.map((item) => item.quantity));
  const expiryCounts = ["normal", "watch", "near_expiry", "critical", "expired"].map((status) => ({ status, count: state.batches.filter((batch) => expiryStatus(batch) === status).length }));

  return <div className="space-y-5">
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">{cards.map((card) => <button key={card.title} onClick={card.action} disabled={!card.action} className="text-left disabled:cursor-default"><Card className="h-full p-4 transition hover:-translate-y-0.5 hover:shadow-md"><div className="flex items-start justify-between"><span className={`grid size-9 place-items-center rounded-xl ${card.danger ? "bg-red-50 text-red-600 dark:bg-red-950/50" : card.alert ? "bg-amber-50 text-amber-600 dark:bg-amber-950/50" : "bg-secondary text-primary"}`}><card.icon className="size-4" /></span>{card.action && <ArrowRight className="size-3.5 text-muted-foreground" />}</div><p className="mt-4 text-[11px] font-semibold text-muted-foreground">{card.title}</p><p className="mt-1 font-display text-xl font-bold">{card.value}</p></Card></button>)}</div>
    <div className="grid gap-5 xl:grid-cols-[1.1fr_.9fr]">
      <Card className="p-5"><h2 className="font-display font-semibold">Stock by category</h2><p className="mt-1 text-xs text-muted-foreground">Dispatchable units across all locations</p><div className="mt-5 space-y-3">{categories.slice(0, 8).map((item) => <button key={item.category} onClick={() => openInventory({ category: item.category })} className="block w-full text-left"><div className="mb-1.5 flex justify-between text-xs"><span className="font-semibold">{item.category}</span><span className="text-muted-foreground">{item.quantity}</span></div><div className="h-2 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(4, item.quantity / maxCategory * 100)}%` }} /></div></button>)}</div></Card>
      <Card className="p-5"><h2 className="font-display font-semibold">Expiry timeline</h2><p className="mt-1 text-xs text-muted-foreground">Live batch classification by effective expiry</p><div className="mt-5 grid grid-cols-5 gap-2">{expiryCounts.map((entry) => <button key={entry.status} onClick={() => openInventory({ expiry: entry.status })} className="rounded-xl bg-muted/55 p-3 text-center hover:bg-muted"><p className="font-display text-2xl font-bold">{entry.count}</p><p className="mt-1 text-[10px] font-semibold capitalize text-muted-foreground">{entry.status.replace("_", " ")}</p></button>)}</div><div className="mt-5 rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900 dark:bg-amber-950/30"><div className="flex gap-3"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" /><div><p className="text-xs font-bold text-amber-800 dark:text-amber-300">Critical stock needs manager approval</p><p className="mt-1 text-xs text-amber-700/80 dark:text-amber-300/70">FEFO uses critical batches first, but dispatch requires an explicit confirmation.</p></div></div></div></Card>
    </div>
    <div className="grid gap-5 xl:grid-cols-2">
      <AlertTable title="Low stock" rows={lowItems.map((item) => ({ id: item.id, primary: `${item.sku} · ${item.name}`, secondary: `${itemAvailable(state, item.id)} available / reorder ${item.reorderLevel}`, badge: item.category }))} onClick={(id) => openInventory({ itemId: id, stock: "low" })} />
      <AlertTable title="Near-expiry batches" rows={near.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate)).slice(0, 6).map((batch) => { const item = state.items.find((entry) => entry.id === batch.itemId)!; return { id: batch.id, primary: `${item.sku} · ${batch.lotNumber}`, secondary: `${batch.expiryDate} · ${batch.availableQty} available`, badge: expiryStatus(batch) }; })} onClick={(id) => openInventory({ batchId: id })} expiry />
    </div>
    <div className="grid gap-5 xl:grid-cols-[1.2fr_.8fr]">
      <Card className="overflow-hidden"><div className="border-b px-5 py-4"><h2 className="font-display font-semibold">Recent movements</h2></div><div className="divide-y">{state.movements.slice().sort((a, b) => b.at.localeCompare(a.at)).slice(0, 7).map((movement) => <div key={movement.id} className="flex items-center gap-3 px-5 py-3"><span className="grid size-8 place-items-center rounded-full bg-secondary text-primary"><Boxes className="size-3.5" /></span><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold capitalize">{movement.type.replace("_", " ")} · {movement.note}</p><p className="mt-0.5 text-[11px] text-muted-foreground">{movement.reference || movement.actor} · {new Date(movement.at).toLocaleString()}</p></div>{movement.quantity != null && <Badge variant="neutral">{movement.quantity}</Badge>}</div>)}</div></Card>
      <Card className="overflow-hidden"><div className="border-b px-5 py-4"><h2 className="font-display font-semibold">Warehouse / location summary</h2></div><div className="divide-y">{state.warehouses.map((warehouse) => { const batches = state.batches.filter((batch) => batch.warehouseId === warehouse.id); return <div key={warehouse.id} className="px-5 py-4"><div className="flex justify-between"><div><p className="text-sm font-semibold">{warehouse.name}</p><p className="mt-1 text-xs text-muted-foreground">{warehouse.temperatureZone} · {state.locations.filter((location) => location.warehouseId === warehouse.id).length} locations</p></div><Badge>{batches.reduce((sum, batch) => sum + batch.availableQty, 0)} units</Badge></div>{batches[0] && <p className="mt-2 truncate text-[10px] text-muted-foreground">Example: {locationLabel(state, batches[0].locationId)}</p>}</div>; })}</div></Card>
    </div>
  </div>;
}

function AlertTable({ title, rows, onClick, expiry }: { title: string; rows: Array<{ id: string; primary: string; secondary: string; badge: string }>; onClick: (id: string) => void; expiry?: boolean }) {
  return <Card className="overflow-hidden"><div className="border-b px-5 py-4"><h2 className="font-display font-semibold">{title}</h2></div><div className="divide-y">{rows.length ? rows.map((row) => <button key={row.id} onClick={() => onClick(row.id)} className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-muted/30"><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold">{row.primary}</p><p className="mt-1 text-[11px] text-muted-foreground">{row.secondary}</p></div>{expiry ? <Badge variant={row.badge === "critical" ? "danger" : "warning"}>{row.badge.replace("_", " ")}</Badge> : <Badge variant="neutral">{row.badge}</Badge>}<ArrowRight className="size-3.5 text-muted-foreground" /></button>) : <p className="p-8 text-center text-xs text-muted-foreground">No alerts.</p>}</div></Card>;
}

