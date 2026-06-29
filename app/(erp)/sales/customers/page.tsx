import { PageHeader } from "@/components/erp/page-header";
import { SalesMasterManager } from "@/components/sales/sales-client";
import { SalesNav } from "@/components/sales/sales-nav";
import { SalesPagination } from "@/components/sales/sales-pagination";
import { isDemoUser } from "@/lib/auth/demo";
import { hasPermission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { demoCustomers, demoUsers } from "@/lib/demo/business";
import { createClient } from "@/lib/supabase/server";

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ search?: string; status?: string; page?: string }> }) {
  const user = await requirePermission("sales.view"); const params = await searchParams; const page = Math.max(1, Number(params.page || 1)); const pageSize = 25; const demoMode = isDemoUser(user); const supabase = demoMode ? null : await createClient();
  if (demoMode) {
    const rows = demoCustomers.filter((row) => (!params.status || row.status === params.status) && (!params.search || `${row.customer_code} ${row.display_name} ${row.email}`.toLowerCase().includes(params.search.toLowerCase())));
    return <><PageHeader eyebrow="Sales" title="Customers" description="Tenant-scoped accounts, contacts, addresses, payment terms, and ownership." /><SalesNav /><form className="mb-5 flex gap-2"><input className="h-10 flex-1 rounded-lg border bg-card px-3 text-sm" name="search" placeholder="Search customers" defaultValue={params.search} /><select className="h-10 rounded-lg border bg-card px-3 text-sm" name="status" defaultValue={params.status || ""}><option value="">All statuses</option><option>active</option><option>inactive</option></select><button className="h-10 rounded-lg bg-secondary px-4 text-xs font-semibold">Filter</button></form><SalesMasterManager entity="customers" rows={rows} users={demoUsers} canManage={hasPermission(user.permissions, "sales.create")} /><SalesPagination page={page} count={rows.length} params={params} /></>;
  }
  let query = supabase!.from("customers").select("*", { count: "exact" });
  if (params.search) query = query.or(`customer_code.ilike.%${params.search}%,display_name.ilike.%${params.search}%,email.ilike.%${params.search}%`);
  if (params.status) query = query.eq("status", params.status);
  const [{ data: rows, count }, { data: users }] = await Promise.all([query.order("display_name").range((page - 1) * pageSize, page * pageSize - 1), supabase!.from("profiles").select("id,full_name").eq("is_active", true).order("full_name")]);
  const ownerOptions = hasPermission(user.permissions, "sales.manage") ? users || [] : (users || []).filter((owner) => owner.id === user.id);
  return <><PageHeader eyebrow="Sales" title="Customers" description="Tenant-scoped accounts, contacts, addresses, payment terms, and ownership." /><SalesNav /><form className="mb-5 flex gap-2"><input className="h-10 flex-1 rounded-lg border bg-card px-3 text-sm" name="search" placeholder="Search customers" defaultValue={params.search} /><select className="h-10 rounded-lg border bg-card px-3 text-sm" name="status" defaultValue={params.status || ""}><option value="">All statuses</option><option>active</option><option>inactive</option></select><button className="h-10 rounded-lg bg-secondary px-4 text-xs font-semibold">Filter</button></form><SalesMasterManager entity="customers" rows={rows || []} users={ownerOptions} canManage={hasPermission(user.permissions, "sales.create")} /><SalesPagination page={page} count={count || 0} params={params} /></>;
}
