import { PageHeader } from "@/components/erp/page-header";
import { QuotationBuilder } from "@/components/sales/sales-client";
import { SalesNav } from "@/components/sales/sales-nav";
import { hasPermission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

const editableLineColumns = "id,catalog_item_id,line_no,item_snapshot,description,unit,quantity,unit_price,discount_type,discount_value,tax_rate,line_subtotal,line_tax,line_total,created_at,updated_at";

export default async function NewQuotationPage({ searchParams }: { searchParams: Promise<{ id?: string; customer?: string; lead?: string }> }) {
  const user = await requirePermission("sales.create");
  const params = await searchParams;
  const supabase = await createClient();
  const canSalesManage = hasPermission(user.permissions, "sales.manage");
  const canEstimate = canSalesManage || hasPermission(user.permissions, "finance.view");
  const [{ data: customers }, { data: leads }, { data: catalog }, { data: users }, initialResult] = await Promise.all([
    supabase!.from("customers").select("id,display_name").eq("status", "active").order("display_name"),
    supabase!.from("leads").select("id,company_name").in("stage", ["qualified", "proposal", "won"]).order("company_name"),
    supabase!.rpc("sales_catalog", { include_cost: canEstimate }),
    supabase!.from("profiles").select("id,full_name").eq("is_active", true).order("full_name"),
    params.id ? supabase!.from("quotations").select(`*,quotation_items(${editableLineColumns})`).eq("id", params.id).single() : Promise.resolve({ data: null }),
  ]);
  const initial = initialResult.data || { customer_id: params.customer || "", lead_id: params.lead || "" };
  const ownerOptions = canSalesManage ? users || [] : (users || []).filter((owner) => owner.id === user.id);
  return <><PageHeader eyebrow="Sales" title={params.id ? "Edit quotation" : "New quotation"} description="Build customer-facing pricing while PostgreSQL validates every line and total." /><SalesNav /><QuotationBuilder customers={customers || []} leads={leads || []} catalog={catalog || []} users={ownerOptions} canEstimate={canEstimate} initial={initial} /></>;
}
