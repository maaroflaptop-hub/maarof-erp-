import { PageHeader } from "@/components/erp/page-header";
import { SalesMasterManager } from "@/components/sales/sales-client";
import { SalesNav } from "@/components/sales/sales-nav";
import { SalesPagination } from "@/components/sales/sales-pagination";
import { hasPermission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export default async function CatalogPage({ searchParams }: { searchParams: Promise<{ type?: string; search?: string; page?: string }> }) {
  const user = await requirePermission("sales.view"); const params = await searchParams; const page = Math.max(1, Number(params.page || 1)); const pageSize = 25; const canManage = hasPermission(user.permissions, "sales.manage"); const supabase = await createClient();
  const { data } = await supabase!.rpc("sales_catalog", { include_cost: canManage });
  const filtered = (data || []).filter((item: any) => (!params.type || item.item_type === params.type) && (!params.search || `${item.item_code} ${item.name}`.toLowerCase().includes(params.search.toLowerCase())));
  const rows = filtered.slice((page - 1) * pageSize, page * pageSize);
  return <><PageHeader eyebrow="Sales" title="Product and service catalog" description="One catalog for priced products, non-shippable services, tax, and protected estimated cost." /><SalesNav /><form className="mb-5 flex gap-2"><input name="search" className="h-10 flex-1 rounded-lg border bg-card px-3 text-sm" placeholder="Search catalog" defaultValue={params.search} /><select className="h-10 rounded-lg border bg-card px-3 text-sm" name="type" defaultValue={params.type || ""}><option value="">All item types</option><option>product</option><option>service</option><option>consumable</option></select><button className="h-10 rounded-lg bg-secondary px-4 text-xs font-semibold">Filter</button></form><SalesMasterManager entity="catalog" rows={rows} users={[]} canManage={canManage} /><SalesPagination page={page} count={filtered.length} params={params} /></>;
}
