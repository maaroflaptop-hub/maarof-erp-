"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { toast } from "sonner";
import { createWarehouseSeed, WAREHOUSE_STORAGE_KEY } from "@/lib/warehouse/seed";
import type { WarehouseState } from "@/lib/warehouse/types";

type WarehouseContextValue = {
  state: WarehouseState;
  update: (recipe: (current: WarehouseState) => WarehouseState) => void;
  reset: () => void;
};

const WarehouseContext = createContext<WarehouseContextValue | null>(null);

export function WarehouseProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<WarehouseState | null>(null);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(WAREHOUSE_STORAGE_KEY);
      const parsed = stored ? JSON.parse(stored) as WarehouseState : null;
      if (parsed?.version === 1 && Array.isArray(parsed.batches)) setState(parsed);
      else {
        const seed = createWarehouseSeed(); localStorage.setItem(WAREHOUSE_STORAGE_KEY, JSON.stringify(seed)); setState(seed);
      }
    } catch {
      const seed = createWarehouseSeed(); localStorage.setItem(WAREHOUSE_STORAGE_KEY, JSON.stringify(seed)); setState(seed);
    }
  }, []);

  function update(recipe: (current: WarehouseState) => WarehouseState) {
    setState((current) => {
      if (!current) return current;
      const next = recipe(current);
      localStorage.setItem(WAREHOUSE_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }

  function reset() {
    if (!window.confirm("Reset all Warehouse demo changes and restore the original data?")) return;
    const seed = createWarehouseSeed();
    localStorage.setItem(WAREHOUSE_STORAGE_KEY, JSON.stringify(seed));
    setState(seed); toast.success("Warehouse demo data reset");
  }

  if (!state) return <div className="grid min-h-96 place-items-center rounded-2xl border bg-card"><div className="text-center"><div className="mx-auto size-9 animate-spin rounded-full border-4 border-primary/20 border-t-primary" /><p className="mt-3 text-sm text-muted-foreground">Preparing warehouse data…</p></div></div>;
  return <WarehouseContext.Provider value={{ state, update, reset }}>{children}</WarehouseContext.Provider>;
}

export function useWarehouse() {
  const value = useContext(WarehouseContext);
  if (!value) throw new Error("useWarehouse must be used inside WarehouseProvider");
  return value;
}

