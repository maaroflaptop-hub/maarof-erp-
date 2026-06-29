import { VendorManager } from "@/components/finance/finance-client";
import { FinanceNav } from "@/components/finance/finance-nav";
import { PageHeader } from "@/components/erp/page-header";
import { SalesPagination } from "@/components/sales/sales-pagination";
import { isDemoUser } from "@/lib/auth/demo";
import { hasPermission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { demoVendorBalances, demoVendors } from "@/lib/demo/business";
import { createClient } from "@/lib/supabase/server";

export default async function VendorsPage({ searchParams }: { searchParams: Promise<{ search?: string; status?: string; page?: string }> }) {
  const user = await requirePermission("finance.view");
  const params = await searchParams;
  const page = Math.max(1, Number(params.page || 1));
  const pageSize = 25;
  const demoMode = isDemoUser(user);
  const supabase = demoMode ? null : await createClient();
  let rows: any[] = [];
  let count = 0;
  if (demoMode) {
    rows = demoVendors.filter((row) => (!params.status || row.status === params.status) && (!params.search || `${row.vendor_code} ${row.display_name} ${row.legal_name}`.toLowerCase().includes(params.search.toLowerCase()))).map((row) => ({ ...row, outstanding: demoVendorBalances.filter((balance) => balance.vendor_id === row.id) }));
    count = rows.length;
  } else {
    let query = supabase!.from("vendors").select("*", { count: "exact" });
    if (params.search) query = query.or(`vendor_code.ilike.%${params.search}%,display_name.ilike.%${params.search}%,legal_name.ilike.%${params.search}%`);
    if (params.status) query = query.eq("status", params.status);
    const [{ data, count: total }, { data: balances }] = await Promise.all([query.order("display_name").range((page - 1) * pageSize, page * pageSize - 1), supabase!.from("finance_vendor_outstanding").select("*")]);
    rows = (data || []).map((row) => ({ ...row, outstanding: (balances || []).filter((balance) => balance.vendor_id === row.id) }));
    count = total || 0;
  }
  return <><PageHeader eyebrow="Finance" title="Vendors" description="Active and inactive suppliers, payment terms, contacts, and expense relationships." /><FinanceNav /><form className="mb-5 flex gap-2"><input className="h-10 flex-1 rounded-lg border bg-card px-3 text-sm" name="search" placeholder="Search vendors" defaultValue={params.search} /><select className="h-10 rounded-lg border bg-card px-3 text-sm" name="status" defaultValue={params.status || ""}><option value="">All statuses</option><option>active</option><option>inactive</option></select><button className="h-10 rounded-lg bg-secondary px-4 text-xs font-semibold">Filter</button></form><VendorManager rows={rows} canCreate={hasPermission(user.permissions, "finance.create")} canUpdate={hasPermission(user.permissions, "finance.update")} /><SalesPagination page={page} count={count} params={params} /></>;
}
