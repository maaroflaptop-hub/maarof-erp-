/**
 * Checked-in Phase 2 database contract.
 * Regenerate after applying migrations with:
 * `supabase gen types typescript --project-id <project-ref> > lib/database.types.ts`
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type RecordStatus = "draft" | "active" | "inactive" | "pending" | "approved" | "rejected" | "closed" | "cancelled";
type InvoiceStatus = "draft" | "issued" | "partially_paid" | "paid" | "overdue" | "void" | "cancelled";
type ShipmentStatus = "draft" | "ready" | "in_transit" | "delivered" | "delayed" | "cancelled";
type QuotationStatus = "draft" | "sent" | "accepted" | "rejected" | "expired" | "converted" | "cancelled";
type SalesOrderStatus = "draft" | "confirmed" | "partially_fulfilled" | "fulfilled" | "cancelled";
type Table<Row, Insert = Partial<Row>, Update = Partial<Insert>> = { Row: Row; Insert: Insert; Update: Update; Relationships: [] };
type TenantRow = { id: string; company_id: string; created_at: string };

export interface Database {
  public: {
    Tables: {
      companies: Table<{
        id: string; name: string; legal_name: string; slug: string; currency: string; timezone: string;
        tax_registration_number: string | null; registration_number: string | null; email: string | null;
        phone: string | null; website: string | null; address: Json; logo_path: string | null;
        settings: Json; is_active: boolean; created_at: string; updated_at: string;
      }>;
      branches: Table<TenantRow & {
        code: string; name: string; legal_name: string | null; email: string | null; phone: string | null;
        timezone: string; address: Json; is_head_office: boolean; is_active: boolean; updated_at: string;
      }>;
      profiles: Table<{
        id: string; company_id: string; default_branch_id: string | null; full_name: string; job_title: string | null;
        phone: string | null; avatar_path: string | null; is_active: boolean; created_at: string; updated_at: string;
      }>;
      roles: Table<{
        id: string; company_id: string | null; name: string; display_name: string; description: string | null;
        is_system: boolean; created_at: string;
      }>;
      permissions: Table<{ id: string; code: string; module: string; action: string; description: string | null }>;
      role_permissions: Table<{ role_id: string; permission_id: string }>;
      user_roles: Table<{ company_id: string; user_id: string; role_id: string; assigned_by: string | null; assigned_at: string }>;
      departments: Table<TenantRow & {
        branch_id: string | null; code: string; name: string; description: string | null;
        manager_employee_id: string | null; is_active: boolean; updated_at: string;
      }>;
      employees: Table<TenantRow & {
        employee_code: string; user_id: string | null; branch_id: string | null; department_id: string | null;
        designation_id: string | null; first_name: string; last_name: string | null; full_name: string;
        work_email: string | null; personal_email: string | null; job_title: string | null;
        manager_employee_id: string | null; employment_type: string; joining_date: string | null;
        termination_date: string | null; phone: string | null; employee_category: string | null;
        work_shift: string | null; grade_band: string | null; business_unit: string | null;
        cost_centre: string | null; working_company_name: string | null; sponsor_name: string | null;
        wps_sponsor: string | null; status: RecordStatus; archived_at: string | null; archived_by: string | null;
        metadata: Json; created_by: string | null; updated_at: string;
      }>;
      designations: Table<TenantRow & { department_id: string | null; code: string; name: string; description: string | null; is_active: boolean; updated_at: string }>;
      employee_sensitive_details: Table<{ employee_id: string; company_id: string; date_of_birth: string | null; gender: string | null; marital_status: string | null; nationality: string | null; personal_mobile: string | null; residence_id_number: string | null; residence_id_expiry: string | null; bank_details: Json; passport_details: Json; basic_salary: number | null; hra: number | null; total_salary: number | null; raw_import_data: Json; created_at: string; updated_at: string }>;
      employee_documents: Table<TenantRow & { employee_id: string; document_type: string; title: string; bucket: string; storage_path: string; original_name: string; mime_type: string; size_bytes: number; expires_on: string | null; is_sensitive: boolean; uploaded_by: string }>;
      leave_types: Table<TenantRow & { code: string; name: string; annual_entitlement: number; is_paid: boolean; requires_attachment: boolean; is_active: boolean; updated_at: string }>;
      leave_requests: Table<TenantRow & { employee_id: string; leave_type_id: string; start_date: string; end_date: string; total_days: number; reason: string | null; status: RecordStatus; approver_employee_id: string | null; approved_by: string | null; approved_at: string | null; rejection_reason: string | null; attachment_path: string | null; updated_at: string }>;
      attendance_records: Table<TenantRow & { employee_id: string; attendance_date: string; status: string; check_in: string | null; check_out: string | null; work_minutes: number | null; notes: string | null; source: string; created_by: string | null; updated_at: string }>;
      employee_import_logs: Table<TenantRow & { file_name: string; file_size_bytes: number; mode: string; status: string; total_rows: number; created_rows: number; updated_rows: number; skipped_rows: number; error_rows: number; errors: Json; imported_by: string }>;
      customers: Table<TenantRow & {
        branch_id: string | null; customer_code: string; customer_type: "company" | "individual"; legal_name: string; display_name: string;
        contact_person: string | null; tax_registration_no: string | null; email: string | null; phone: string | null; alternate_phone: string | null;
        billing_address: Json; shipping_address: Json; credit_limit: number | null; payment_terms: number; currency_code: string;
        notes: string | null; assigned_sales_user_id: string | null; status: RecordStatus; updated_at: string;
      }>;
      leads: Table<TenantRow & { lead_code: string; company_name: string; contact_name: string | null; email: string | null; phone: string | null; source: string | null; estimated_value: number; currency_code: string; stage: string; expected_close_date: string | null; assigned_sales_user_id: string | null; customer_id: string | null; notes: string | null; lost_reason: string | null; updated_at: string }>;
      products: Table<TenantRow & {
        sku: string; name: string; description: string | null; product_type: string; category: string | null;
        unit_of_measure: string; barcode: string | null; sales_price: number; cost_price: number; tax_rate: number;
        track_inventory: boolean; is_active: boolean; currency_code: string; requires_shipping: boolean; inventory_item_id: string | null; metadata: Json; created_by: string | null; updated_at: string;
      }>;
      quotations: Table<TenantRow & {
        branch_id: string | null; quotation_no: string; customer_id: string | null; lead_id: string | null; customer_snapshot: Json; quotation_date: string;
        valid_until: string | null; currency_code: string; payment_terms: number; billing_address_snapshot: Json; shipping_address_snapshot: Json; subtotal: number; discount_total: number; tax_total: number;
        grand_total: number; status: QuotationStatus; terms_and_conditions: string | null; notes: string | null;
        assigned_sales_user_id: string | null; created_by: string | null; approved_by: string | null; approved_at: string | null; converted_sales_order_id: string | null; updated_at: string;
      }>;
      quotation_items: Table<TenantRow & {
        quotation_id: string; catalog_item_id: string | null; line_no: number; item_snapshot: Json; description: string; unit: string;
        quantity: number; unit_price: number; discount_type: string | null; discount_value: number; tax_rate: number; line_subtotal: number; line_tax: number; line_total: number;
        estimated_unit_cost: number | null; estimated_line_cost: number | null; margin_amount: number | null; margin_percent: number | null; updated_at: string;
      }>;
      sales_orders: Table<TenantRow & {
        branch_id: string | null; quotation_id: string | null; sales_order_no: string; customer_id: string; lead_id: string | null; customer_snapshot: Json;
        order_date: string; expected_delivery_date: string | null; currency_code: string; payment_terms: number; billing_address_snapshot: Json; shipping_address_snapshot: Json;
        subtotal: number; discount_total: number; tax_total: number; grand_total: number; status: SalesOrderStatus; finance_status: string; shipping_status: string;
        finance_ready_at: string | null; shipping_ready_at: string | null; confirmed_by: string | null; confirmed_at: string | null; assigned_sales_user_id: string | null;
        notes: string | null; terms_and_conditions: string | null; created_by: string | null; approved_by: string | null; updated_at: string;
      }>;
      sales_order_items: Table<TenantRow & {
        sales_order_id: string; catalog_item_id: string | null; sku: string | null; line_no: number; item_snapshot: Json; description: string; unit: string;
        quantity: number; unit_price: number; discount_value: number; tax_rate: number; line_subtotal: number; line_tax: number; line_total: number; requires_shipping: boolean; updated_at: string;
      }>;
      sales_order_events: Table<TenantRow & { sales_order_id: string; event_type: string; old_status: string | null; new_status: string | null; notes: string | null; created_by: string | null }>;
      vendors: Table<TenantRow & {
        vendor_code: string; legal_name: string; display_name: string; contact_person: string | null; email: string | null; phone: string | null;
        alternate_phone: string | null; address: Json; tax_registration_no: string | null; payment_terms: number | null; currency_code: string;
        status: RecordStatus; notes: string | null; updated_at: string;
      }>;
      invoices: Table<TenantRow & {
        branch_id: string | null; invoice_no: string; customer_id: string; sales_order_id: string | null; customer_snapshot: Json;
        billing_address_snapshot: Json; shipping_address_snapshot: Json; invoice_date: string; due_date: string | null; currency_code: string;
        payment_terms: number | null; subtotal: number; discount_total: number; tax_total: number; grand_total: number; amount_paid: number;
        balance_due: number; status: InvoiceStatus; issued_by: string | null; issued_at: string | null; notes: string | null;
        terms_and_conditions: string | null; created_by: string | null; approved_by: string | null; updated_at: string;
      }>;
      invoice_items: Table<TenantRow & {
        invoice_id: string; line_no: number; sales_order_item_id: string | null; catalog_item_id: string | null; item_snapshot: Json;
        description: string; unit: string; quantity: number; unit_price: number; discount_value: number; tax_rate: number;
        line_subtotal: number; line_tax: number; line_total: number; updated_at: string;
      }>;
      payments: Table<TenantRow & {
        branch_id: string | null; payment_no: string; legacy_invoice_id: string | null; customer_id: string | null; vendor_id: string | null;
        payment_type: string; payment_date: string; amount: number; currency_code: string; payment_method: string; reference_no: string | null;
        bank_account_id: string | null; notes: string | null; status: string; received_by: string | null; created_by: string | null; updated_at: string;
      }>;
      payment_allocations: Table<TenantRow & { payment_id: string; invoice_id: string | null; expense_id: string | null; allocated_amount: number }>;
      expenses: Table<TenantRow & {
        branch_id: string | null; expense_no: string; vendor_id: string | null; account_id: string | null; expense_date: string; due_date: string | null;
        category: string; description: string; subtotal: number; tax_total: number; grand_total: number; amount_paid: number; balance_due: number;
        currency_code: string; payment_method: string | null; receipt_file_id: string | null; payment_status: string; expense_status: string;
        reference_no: string | null; submitted_by: string | null; approved_by: string | null; approved_at: string | null; notes: string | null;
        created_by: string | null; updated_at: string;
      }>;
      expense_receipts: Table<TenantRow & { expense_id: string; file_name: string; storage_path: string; mime_type: string; file_size: number; uploaded_by: string }>;
      finance_events: Table<TenantRow & { entity_type: string; entity_id: string; event_type: string; old_status: string | null; new_status: string | null; notes: string | null; created_by: string | null }>;
      finance_document_sequences: Table<{ company_id: string; document_type: string; last_value: number }>;
      shipments: Table<TenantRow & {
        branch_id: string | null; shipment_number: string; sales_order_id: string; carrier: string | null;
        tracking_number: string | null; ship_date: string | null; estimated_delivery: string | null;
        delivered_at: string | null; destination: Json; shipping_cost: number; currency: string;
        notes: string | null; status: ShipmentStatus; created_by: string | null; updated_at: string;
      }>;
      uploaded_files: Table<TenantRow & {
        branch_id: string | null; bucket: string; path: string; original_name: string | null;
        entity_type: string | null; entity_id: string | null; mime_type: string | null;
        size_bytes: number | null; checksum_sha256: string | null; visibility: string; uploaded_by: string | null;
      }>;
      audit_logs: Table<{
        id: number; company_id: string; branch_id: string | null; actor_id: string | null; action: string;
        entity_type: string; entity_id: string | null; old_data: Json | null; new_data: Json | null;
        metadata: Json; request_id: string | null; ip_address: string | null; user_agent: string | null; created_at: string;
      }>;
    };
    Views: {
      finance_sales_order_queue: { Row: { id: string; company_id: string; sales_order_no: string; customer_id: string; customer_snapshot: Json; order_date: string; currency_code: string; payment_terms: number; subtotal: number; discount_total: number; tax_total: number; grand_total: number; finance_status: string; finance_ready_at: string | null; assigned_sales_user_id: string | null }; Relationships: [] };
      finance_pending_items: { Row: { company_id: string; item_type: string; id: string; document_no: string; party_id: string | null; vendor_id: string | null; party_name: string; document_date: string; due_date: string | null; currency_code: string; balance_due: number; status: string; ageing_bucket: string; assigned_sales_user_id: string | null }; Relationships: [] };
      finance_vendor_outstanding: { Row: { company_id: string; vendor_id: string; currency_code: string; outstanding_expense_count: number; outstanding_balance: number }; Relationships: [] };
    };
    Functions: {
      current_company_id: { Args: Record<PropertyKey, never>; Returns: string | null };
      current_branch_id: { Args: Record<PropertyKey, never>; Returns: string | null };
      current_organization_id: { Args: Record<PropertyKey, never>; Returns: string | null };
      has_permission: { Args: { required_code: string }; Returns: boolean };
      my_permissions: { Args: Record<PropertyKey, never>; Returns: { code: string }[] };
      log_export: { Args: { entity: string; details?: Json }; Returns: undefined };
      current_employee_id: { Args: Record<PropertyKey, never>; Returns: string | null };
      is_employee_in_reporting_tree: { Args: { target_employee_id: string }; Returns: boolean };
      can_view_employee: { Args: { target_employee_id: string }; Returns: boolean };
      review_leave_request: { Args: { request_id: string; decision: string; reviewer_note?: string | null }; Returns: Json };
      cancel_my_leave_request: { Args: { request_id: string }; Returns: Json };
      next_sales_document_number: { Args: { kind: string }; Returns: string };
      save_catalog_item: { Args: { item_id: string | null; payload: Json }; Returns: string };
      save_quotation: { Args: { quote_id: string | null; payload: Json; lines: Json }; Returns: string };
      transition_quotation: { Args: { quote_id: string; new_status: QuotationStatus }; Returns: Json };
      convert_quotation_to_order: { Args: { quote_id: string }; Returns: string };
      confirm_sales_order: { Args: { order_id: string }; Returns: Json };
      cancel_sales_order: { Args: { order_id: string; reason?: string | null }; Returns: Json };
      convert_lead_to_customer: { Args: { lead_id: string }; Returns: string };
      create_invoice_from_sales_order: { Args: { order_id: string; invoice_on?: string; due_on?: string | null; memo?: string | null }; Returns: string };
      transition_invoice: { Args: { invoice_id: string; target_status: InvoiceStatus; event_note?: string | null }; Returns: Json };
      post_finance_payment: { Args: { payload: Json; allocations: Json }; Returns: string };
      void_finance_payment: { Args: { payment_id: string; reason?: string | null }; Returns: undefined };
      save_finance_vendor: { Args: { vendor_id: string | null; payload: Json }; Returns: string };
      save_finance_expense: { Args: { expense_id: string | null; payload: Json }; Returns: string };
      transition_finance_expense: { Args: { expense_id: string; target_status: string; event_note?: string | null }; Returns: Json };
      finance_profit_loss: { Args: { date_from: string; date_to: string }; Returns: { revenue: number; expenses: number; net_profit: number }[] };
      finance_dashboard_summary: { Args: { date_from: string; date_to: string }; Returns: Json };
      finance_monthly_trend: { Args: { date_from: string; date_to: string }; Returns: { month: string; income: number; expense: number }[] };
    };
    Enums: {
      record_status: RecordStatus;
      invoice_status: InvoiceStatus;
      shipment_status: ShipmentStatus;
    };
    CompositeTypes: Record<string, never>;
  };
}
