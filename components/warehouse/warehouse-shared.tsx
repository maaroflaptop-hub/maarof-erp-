"use client";

import type { LucideIcon } from "lucide-react";
import { Activity, Boxes, ClipboardCheck, LayoutDashboard, PackageOpen, Send, Truck, FileChartColumn } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { daysToExpiry, expiryStatus } from "@/lib/warehouse/logic";
import type { QAStatus, WarehouseBatch, WarehouseTab } from "@/lib/warehouse/types";

export const control = "h-10 w-full rounded-lg border bg-background px-3 text-sm outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/15";
export const label = "mb-1.5 block text-xs font-semibold text-muted-foreground";

const tabs: Array<{ id: WarehouseTab; label: string; icon: LucideIcon }> = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "inventory", label: "Inventory", icon: Boxes },
  { id: "receiving", label: "Receiving", icon: PackageOpen },
  { id: "dispatch", label: "Pick & Dispatch", icon: Send },
  { id: "transfers", label: "Transfers", icon: Truck },
  { id: "qa", label: "Quarantine / QA", icon: ClipboardCheck },
  { id: "reports", label: "Reports", icon: FileChartColumn },
];

export function WarehouseTabs({ active, onChange }: { active: WarehouseTab; onChange: (tab: WarehouseTab) => void }) {
  return <div className="mb-5 flex gap-1 overflow-x-auto rounded-xl border bg-card p-1.5">{tabs.map((tab) => <button key={tab.id} onClick={() => onChange(tab.id)} className={cn("flex h-9 shrink-0 items-center gap-2 rounded-lg px-3 text-xs font-semibold transition", active === tab.id ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground")}><tab.icon className="size-4" />{tab.label}</button>)}</div>;
}

export function ExpiryBadge({ batch }: { batch: Pick<WarehouseBatch, "expiryDate" | "postOpeningExpiryDate"> }) {
  const status = expiryStatus(batch);
  const variants = { normal: "success", watch: "default", near_expiry: "warning", critical: "danger", expired: "danger" } as const;
  return <Badge variant={variants[status]}>{status.replace("_", " ")}</Badge>;
}

export function QaBadge({ status }: { status: QAStatus }) {
  const variant = status === "approved" ? "success" : status === "pending" ? "warning" : "danger";
  return <Badge variant={variant}>{status}</Badge>;
}

export function DaysLeft({ batch }: { batch: Pick<WarehouseBatch, "expiryDate" | "postOpeningExpiryDate"> }) {
  const effective = batch.postOpeningExpiryDate && batch.postOpeningExpiryDate < batch.expiryDate ? batch.postOpeningExpiryDate : batch.expiryDate;
  const days = daysToExpiry(effective);
  return <span className={cn("font-semibold", days <= 30 ? "text-red-600 dark:text-red-400" : days <= 90 ? "text-amber-600" : "")}>{days} days</span>;
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return <div className="grid min-h-48 place-items-center p-8 text-center"><div><Activity className="mx-auto size-8 text-muted-foreground/40" /><p className="mt-3 text-sm font-semibold">{title}</p><p className="mt-1 text-xs text-muted-foreground">{description}</p></div></div>;
}

