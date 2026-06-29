import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/erp/page-header";
import { SalesNav } from "@/components/sales/sales-nav";
import { SalesPagination } from "@/components/sales/sales-pagination";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils";

export default async function QuotationsPage({ searchParams }: { searchParams: Promise<{ search?: string; status?: string; customer?: string; page?: string }> }) {
  await requirePermission("sales.view");
  const params = await searchParams;
  const page = Math.max(1, Number(params.page || 1));
  const pageSize = 25;
  const supabase = await createClient();
  let query = supabase!.from("quotations").select("id,quotation_no,quotation_date,valid_until,currency_code,grand_total,status,customer_snapshot,assigned_sales_user_id,customers(display_name)", { count: "exact" });
  if (params.search) query = query.ilike("quotation_no", `%${params.search}%`);
  if (params.status) query = query.eq("status", params.status);
  if (params.customer) query = query.eq("customer_id", params.customer);
  const [{ data: rows, count }, { data: customers }, { data: profiles }] = await Promise.all([
    query.order("quotation_date", { ascending: false }).range((page - 1) * pageSize, page * pageSize - 1),
    supabase!.from("customers").select("id,display_name").eq("status", "active").order("display_name"),
    supabase!.from("profiles").select("id,full_name").eq("is_active", true),
  ]);
  const ownerNames = new Map((profiles || []).map((profile) => [profile.id, profile.full_name]));
  return <><div className="flex items-end justify-between gap-4"><PageHeader eyebrow="Sales" title="Quotations" description={`${count || 0} quotations available within your sales scope.`} /><Link href="/sales/quotations/new" className={`${buttonVariants()} mb-7`}><Plus />New quotation</Link></div><SalesNav /><Card className="overflow-hidden"><form className="grid gap-3 border-b p-4 md:grid-cols-[1fr_180px_220px_auto]"><input className="h-10 rounded-lg border bg-background px-3 text-sm" name="search" placeholder="Quotation number" defaultValue={params.search} /><select className="h-10 rounded-lg border bg-background px-3 text-sm" name="status" defaultValue={params.status || ""}><option value="">All statuses</option>{["draft", "sent", "accepted", "rejected", "expired", "converted", "cancelled"].map((status) => <option key={status}>{status}</option>)}</select><select className="h-10 rounded-lg border bg-background px-3 text-sm" name="customer" defaultValue={params.customer || ""}><option value="">All customers</option>{customers?.map((customer) => <option key={customer.id} value={customer.id}>{customer.display_name}</option>)}</select><button className="rounded-lg bg-secondary px-4 text-xs font-semibold">Filter</button></form><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-muted/50 text-xs text-muted-foreground"><tr><th className="px-5 py-3">Quotation</th><th className="px-5 py-3">Customer</th><th className="px-5 py-3">Owner</th><th className="px-5 py-3">Validity</th><th className="px-5 py-3">Total</th><th className="px-5 py-3">Status</th></tr></thead><tbody className="divide-y">{rows?.length ? rows.map((row: any) => <tr key={row.id}><td className="px-5 py-4"><Link href={`/sales/quotations/${row.id}`} className="font-semibold hover:text-primary">{row.quotation_no}</Link><p className="text-xs text-muted-foreground">{row.quotation_date}</p></td><td className="px-5 py-4">{row.customers?.display_name || row.customer_snapshot?.company_name || "Prospect"}</td><td className="px-5 py-4">{ownerNames.get(row.assigned_sales_user_id) || "-"}</td><td className="px-5 py-4">{row.valid_until || "-"}</td><td className="px-5 py-4 font-semibold">{formatMoney(Number(row.grand_total), row.currency_code)}</td><td className="px-5 py-4"><Badge variant={row.status === "accepted" || row.status === "converted" ? "success" : row.status === "rejected" || row.status === "cancelled" ? "danger" : "default"}>{row.status}</Badge></td></tr>) : <tr><td colSpan={6} className="px-5 py-12 text-center text-muted-foreground">No quotations found.</td></tr>}</tbody></table></div></Card><SalesPagination page={page} count={count || 0} params={params} /></>;
}
