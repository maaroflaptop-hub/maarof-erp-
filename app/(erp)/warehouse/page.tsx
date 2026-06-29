import type { Metadata } from "next";
import { WarehouseDemo } from "@/components/warehouse/warehouse-demo";
import { requirePermission } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Warehouse Demo" };

export default async function WarehousePage() {
  await requirePermission("shipping.view");
  return <WarehouseDemo />;
}
