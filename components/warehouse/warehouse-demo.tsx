"use client";

import { useState } from "react";
import { RotateCcw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DashboardTab } from "./warehouse-dashboard";
import { InventoryTab, type InventoryPreset } from "./warehouse-inventory";
import { DispatchTab, QaTab, ReceivingTab, TransfersTab } from "./warehouse-operations";
import { WarehouseProvider, useWarehouse } from "./warehouse-provider";
import { ReportsTab } from "./warehouse-reports";
import { WarehouseTabs } from "./warehouse-shared";
import type { WarehouseTab } from "@/lib/warehouse/types";

export function WarehouseDemo() {
  return <WarehouseProvider><WarehouseDemoContent /></WarehouseProvider>;
}

function WarehouseDemoContent() {
  const { reset } = useWarehouse();
  const [tab, setTab] = useState<WarehouseTab>("dashboard");
  const [inventoryPreset, setInventoryPreset] = useState<InventoryPreset>({});
  const [dispatchItem, setDispatchItem] = useState<string>();

  function openInventory(preset: InventoryPreset) { setInventoryPreset(preset); setTab("inventory"); }
  function openDispatch(itemId: string) { setDispatchItem(itemId); setTab("dispatch"); }

  return <>
    <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><p className="mb-2 text-[11px] font-bold uppercase tracking-[.16em] text-primary">Kaashify › Warehouse Demo</p><h1 className="font-display text-2xl font-bold tracking-[-.035em] sm:text-[28px]">MedTech warehouse control</h1><p className="mt-1.5 text-sm text-muted-foreground">Batch traceability, FEFO dispatch, QA control, cold-chain visibility, and expiry intelligence.</p></div>
      <div className="flex gap-2"><span className="hidden items-center gap-2 rounded-lg border bg-card px-3 text-xs font-semibold text-emerald-700 sm:flex"><ShieldCheck className="size-4" />Local demo data</span><Button variant="outline" onClick={reset}><RotateCcw />Reset Demo Data</Button></div>
    </div>
    <WarehouseTabs active={tab} onChange={setTab} />
    {tab === "dashboard" && <DashboardTab openInventory={openInventory} />}
    {tab === "inventory" && <InventoryTab preset={inventoryPreset} onPresetChange={setInventoryPreset} openDispatch={openDispatch} />}
    {tab === "receiving" && <ReceivingTab onComplete={() => setTab("inventory")} />}
    {tab === "dispatch" && <DispatchTab initialItemId={dispatchItem} />}
    {tab === "transfers" && <TransfersTab />}
    {tab === "qa" && <QaTab />}
    {tab === "reports" && <ReportsTab openInventory={openInventory} />}
  </>;
}

