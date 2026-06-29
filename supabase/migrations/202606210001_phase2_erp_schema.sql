-- Kaashify ERP Phase 2
-- Canonical company/branch schema, business entities, tenant RLS and auditing.
-- This migration is additive to 202606200001_core_erp.sql and preserves existing data.

begin;

-- ---------------------------------------------------------------------------
-- 1. Promote the Phase 1 tenant vocabulary from organization to company.
-- ---------------------------------------------------------------------------

alter table public.organizations rename to companies;

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'profiles', 'roles', 'user_roles', 'audit_logs', 'employees',
    'leave_requests', 'customers', 'vendors', 'accounts', 'invoices',
    'invoice_items', 'opportunities', 'sales_orders', 'sales_order_items',
    'shipments', 'report_definitions', 'file_records'
  ] loop
    execute format('alter table public.%I rename column organization_id to company_id', table_name);
  end loop;
end $$;

alter table public.file_records rename to uploaded_files;

-- Existing Phase 1 audit triggers remain active during this migration. Replace
-- their function immediately after the tenant-column rename so any data
-- backfill below writes company-scoped audit rows instead of referencing the
-- removed organization_id field. A branch-aware version replaces this later.
create or replace function public.capture_audit_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_company uuid;
  old_json jsonb;
  new_json jsonb;
  entity text;
begin
  old_json := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end;
  new_json := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end;
  actor_company := coalesce(
    nullif(new_json ->> 'company_id', '')::uuid,
    nullif(old_json ->> 'company_id', '')::uuid,
    case when tg_table_name = 'companies' then
      coalesce(nullif(new_json ->> 'id', '')::uuid, nullif(old_json ->> 'id', '')::uuid)
    end
  );

  if actor_company is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  entity := coalesce(new_json ->> 'id', old_json ->> 'id');
  insert into public.audit_logs (
    company_id, actor_id, action, entity_type, entity_id, old_data, new_data
  ) values (
    actor_company, auth.uid(), lower(tg_op), tg_table_name, entity, old_json, new_json
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;

alter table public.companies
  add column legal_name text,
  add column registration_number text,
  add column email text,
  add column phone text,
  add column website text,
  add column address jsonb not null default '{}',
  add column logo_path text,
  add column is_active boolean not null default true;

update public.companies set legal_name = name where legal_name is null;
alter table public.companies alter column legal_name set not null;

-- ---------------------------------------------------------------------------
-- 2. Company structure.
-- ---------------------------------------------------------------------------

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  code text not null,
  name text not null,
  legal_name text,
  email text,
  phone text,
  timezone text not null default 'Asia/Qatar',
  address jsonb not null default '{}',
  is_head_office boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, code),
  unique (id, company_id)
);

create unique index one_head_office_per_company
  on public.branches(company_id) where is_head_office = true;

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  branch_id uuid,
  code text not null,
  name text not null,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, code),
  unique (id, company_id),
  constraint department_branch_company_fk foreign key (branch_id, company_id)
    references public.branches(id, company_id) on delete set null (branch_id)
);

alter table public.profiles
  add column default_branch_id uuid,
  add constraint profile_default_branch_company_fk
    foreign key (default_branch_id, company_id) references public.branches(id, company_id) on delete set null (default_branch_id);

alter table public.employees
  add column branch_id uuid,
  add column department_id uuid,
  add column employment_type text not null default 'full_time'
    check (employment_type in ('full_time', 'part_time', 'contract', 'intern', 'temporary')),
  add column date_of_birth date,
  add column personal_email text,
  add column phone text,
  add column termination_date date,
  add constraint employee_branch_company_fk
    foreign key (branch_id, company_id) references public.branches(id, company_id) on delete set null (branch_id),
  add constraint employee_department_company_fk
    foreign key (department_id, company_id) references public.departments(id, company_id) on delete set null (department_id),
  add constraint valid_employment_dates check (termination_date is null or hire_date is null or termination_date >= hire_date),
  add unique (id, company_id);

alter table public.departments
  add column manager_employee_id uuid,
  add constraint department_manager_company_fk
    foreign key (manager_employee_id, company_id) references public.employees(id, company_id) on delete set null (manager_employee_id);

-- Create a head-office branch for every existing company and attach existing users.
insert into public.branches (company_id, code, name, legal_name, timezone, address, is_head_office)
select id, 'HQ', name || ' HQ', legal_name, timezone, address, true
from public.companies
on conflict (company_id, code) do nothing;

update public.profiles p
set default_branch_id = b.id
from public.branches b
where b.company_id = p.company_id and b.is_head_office = true and p.default_branch_id is null;

-- ---------------------------------------------------------------------------
-- 3. Commercial master data.
-- ---------------------------------------------------------------------------

alter table public.customers
  add column branch_id uuid,
  add column customer_type text not null default 'business'
    check (customer_type in ('business', 'individual', 'government', 'healthcare')),
  add column contact_name text,
  add column payment_terms_days integer not null default 30 check (payment_terms_days >= 0),
  add constraint customer_branch_company_fk
    foreign key (branch_id, company_id) references public.branches(id, company_id) on delete set null (branch_id),
  add unique (id, company_id);

alter table public.vendors add unique (id, company_id);
alter table public.accounts add unique (id, company_id);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  sku text not null,
  name text not null,
  description text,
  product_type text not null default 'product'
    check (product_type in ('product', 'service', 'consumable')),
  category text,
  unit_of_measure text not null default 'unit',
  barcode text,
  sales_price numeric(14,2) not null default 0 check (sales_price >= 0),
  cost_price numeric(14,2) not null default 0 check (cost_price >= 0),
  tax_rate numeric(6,3) not null default 0 check (tax_rate between 0 and 100),
  track_inventory boolean not null default false,
  is_active boolean not null default true,
  metadata jsonb not null default '{}',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, sku),
  unique (company_id, barcode),
  unique (id, company_id)
);

-- ---------------------------------------------------------------------------
-- 4. Quotations and sales lifecycle.
-- ---------------------------------------------------------------------------

create table public.quotations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  branch_id uuid,
  quotation_number text not null,
  customer_id uuid not null,
  quotation_date date not null default current_date,
  valid_until date,
  currency char(3) not null default 'QAR',
  subtotal numeric(14,2) not null default 0 check (subtotal >= 0),
  discount_total numeric(14,2) not null default 0 check (discount_total >= 0),
  tax_total numeric(14,2) not null default 0 check (tax_total >= 0),
  total numeric(14,2) generated always as (subtotal - discount_total + tax_total) stored,
  status public.record_status not null default 'draft',
  terms text,
  notes text,
  sales_owner_id uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, quotation_number),
  unique (id, company_id),
  constraint quotation_dates_valid check (valid_until is null or valid_until >= quotation_date),
  constraint quotation_discount_valid check (discount_total <= subtotal),
  constraint quotation_branch_company_fk foreign key (branch_id, company_id)
    references public.branches(id, company_id) on delete set null (branch_id),
  constraint quotation_customer_company_fk foreign key (customer_id, company_id)
    references public.customers(id, company_id) on delete restrict
);

create table public.quotation_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  quotation_id uuid not null,
  product_id uuid,
  line_number integer not null check (line_number > 0),
  description text not null,
  quantity numeric(12,3) not null check (quantity > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  discount_rate numeric(6,3) not null default 0 check (discount_rate between 0 and 100),
  tax_rate numeric(6,3) not null default 0 check (tax_rate between 0 and 100),
  line_subtotal numeric(14,2) generated always as (quantity * unit_price * (1 - discount_rate / 100)) stored,
  created_at timestamptz not null default now(),
  unique (quotation_id, line_number),
  constraint quotation_item_quote_company_fk foreign key (quotation_id, company_id)
    references public.quotations(id, company_id) on delete cascade,
  constraint quotation_item_product_company_fk foreign key (product_id, company_id)
    references public.products(id, company_id) on delete restrict
);

alter table public.sales_orders
  add column branch_id uuid,
  add column quotation_id uuid,
  add constraint sales_order_branch_company_fk foreign key (branch_id, company_id)
    references public.branches(id, company_id) on delete set null (branch_id),
  add constraint sales_order_quotation_company_fk foreign key (quotation_id, company_id)
    references public.quotations(id, company_id) on delete set null (quotation_id),
  add unique (id, company_id),
  add constraint sales_order_customer_company_fk foreign key (customer_id, company_id)
    references public.customers(id, company_id) on delete restrict;

alter table public.sales_order_items
  add column product_id uuid,
  add constraint sales_item_order_company_fk foreign key (sales_order_id, company_id)
    references public.sales_orders(id, company_id) on delete cascade,
  add constraint sales_item_product_company_fk foreign key (product_id, company_id)
    references public.products(id, company_id) on delete restrict;

-- ---------------------------------------------------------------------------
-- 5. Finance: invoices, payments and expenses.
-- ---------------------------------------------------------------------------

alter table public.invoices
  add column branch_id uuid,
  add column sales_order_id uuid,
  add column paid_total numeric(14,2) not null default 0 check (paid_total >= 0),
  add column balance_due numeric(14,2) generated always as (subtotal + tax_total - paid_total) stored,
  add constraint invoice_branch_company_fk foreign key (branch_id, company_id)
    references public.branches(id, company_id) on delete set null (branch_id),
  add constraint invoice_order_company_fk foreign key (sales_order_id, company_id)
    references public.sales_orders(id, company_id) on delete set null (sales_order_id),
  add constraint invoice_customer_company_fk foreign key (customer_id, company_id)
    references public.customers(id, company_id) on delete restrict,
  add constraint invoice_paid_total_valid check (paid_total <= subtotal + tax_total),
  add unique (id, company_id);

alter table public.invoice_items
  add column product_id uuid,
  add constraint invoice_item_invoice_company_fk foreign key (invoice_id, company_id)
    references public.invoices(id, company_id) on delete cascade,
  add constraint invoice_item_product_company_fk foreign key (product_id, company_id)
    references public.products(id, company_id) on delete restrict;

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  branch_id uuid,
  payment_number text not null,
  invoice_id uuid,
  customer_id uuid,
  payment_date date not null default current_date,
  amount numeric(14,2) not null check (amount > 0),
  currency char(3) not null default 'QAR',
  payment_method text not null
    check (payment_method in ('cash', 'bank_transfer', 'card', 'cheque', 'online', 'other')),
  reference text,
  notes text,
  status public.record_status not null default 'pending',
  received_by uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, payment_number),
  constraint payment_branch_company_fk foreign key (branch_id, company_id)
    references public.branches(id, company_id) on delete set null (branch_id),
  constraint payment_invoice_company_fk foreign key (invoice_id, company_id)
    references public.invoices(id, company_id) on delete restrict,
  constraint payment_customer_company_fk foreign key (customer_id, company_id)
    references public.customers(id, company_id) on delete restrict
);

alter table public.uploaded_files
  add column branch_id uuid,
  add column original_name text,
  add column checksum_sha256 text,
  add column visibility text not null default 'private'
    check (visibility in ('private', 'company')),
  add constraint uploaded_file_branch_company_fk foreign key (branch_id, company_id)
    references public.branches(id, company_id) on delete set null (branch_id),
  add unique (id, company_id);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  branch_id uuid,
  expense_number text not null,
  vendor_id uuid,
  account_id uuid,
  expense_date date not null default current_date,
  category text not null,
  description text not null,
  amount numeric(14,2) not null check (amount >= 0),
  tax_total numeric(14,2) not null default 0 check (tax_total >= 0),
  total numeric(14,2) generated always as (amount + tax_total) stored,
  currency char(3) not null default 'QAR',
  payment_method text,
  receipt_file_id uuid,
  status public.record_status not null default 'draft',
  submitted_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, expense_number),
  constraint expense_branch_company_fk foreign key (branch_id, company_id)
    references public.branches(id, company_id) on delete set null (branch_id),
  constraint expense_vendor_company_fk foreign key (vendor_id, company_id)
    references public.vendors(id, company_id) on delete restrict,
  constraint expense_account_company_fk foreign key (account_id, company_id)
    references public.accounts(id, company_id) on delete restrict,
  constraint expense_receipt_company_fk foreign key (receipt_file_id, company_id)
    references public.uploaded_files(id, company_id) on delete set null (receipt_file_id)
);

-- ---------------------------------------------------------------------------
-- 6. Shipping and audit metadata.
-- ---------------------------------------------------------------------------

alter table public.shipments
  add column branch_id uuid,
  add column shipping_cost numeric(14,2) not null default 0 check (shipping_cost >= 0),
  add column currency char(3) not null default 'QAR',
  add column notes text,
  add constraint shipment_branch_company_fk foreign key (branch_id, company_id)
    references public.branches(id, company_id) on delete set null (branch_id),
  add constraint shipment_order_company_fk foreign key (sales_order_id, company_id)
    references public.sales_orders(id, company_id) on delete restrict;

alter table public.audit_logs
  add column branch_id uuid,
  add column ip_address inet,
  add column user_agent text,
  add constraint audit_branch_company_fk foreign key (branch_id, company_id)
    references public.branches(id, company_id) on delete set null (branch_id);

-- ---------------------------------------------------------------------------
-- 7. Company context and permission functions.
-- ---------------------------------------------------------------------------

create or replace function public.current_company_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select company_id
  from public.profiles
  where id = auth.uid() and is_active = true
$$;

create or replace function public.current_branch_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select default_branch_id
  from public.profiles
  where id = auth.uid() and is_active = true
$$;

-- Backward-compatible alias for Phase 1 API clients. New code uses company.
create or replace function public.current_organization_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$ select public.current_company_id() $$;

create or replace function public.has_permission(required_code text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    left join public.role_permissions rp on rp.role_id = r.id
    left join public.permissions p on p.id = rp.permission_id
    where ur.user_id = auth.uid()
      and ur.company_id = public.current_company_id()
      and (
        r.name = 'super_admin'
        or p.code = required_code
        or p.code = split_part(required_code, '.', 1) || '.manage'
      )
  )
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where ur.user_id = auth.uid()
      and ur.company_id = public.current_company_id()
      and r.name = 'super_admin'
  )
$$;

create or replace function public.my_permissions()
returns table(code text)
language sql
stable
security definer
set search_path = public
as $$
  select distinct case when r.name = 'super_admin' then '*' else p.code end
  from public.user_roles ur
  join public.roles r on r.id = ur.role_id
  left join public.role_permissions rp on rp.role_id = r.id
  left join public.permissions p on p.id = rp.permission_id
  where ur.user_id = auth.uid()
    and ur.company_id = public.current_company_id()
    and (r.name = 'super_admin' or p.code is not null)
$$;

revoke all on function public.current_company_id() from public, anon;
revoke all on function public.current_branch_id() from public, anon;
revoke all on function public.current_organization_id() from public, anon;
revoke all on function public.has_permission(text) from public, anon;
revoke all on function public.is_super_admin() from public, anon;
revoke all on function public.my_permissions() from public, anon;

grant execute on function public.current_company_id() to authenticated;
grant execute on function public.current_branch_id() to authenticated;
grant execute on function public.current_organization_id() to authenticated;
grant execute on function public.has_permission(text) to authenticated;
grant execute on function public.is_super_admin() to authenticated;
grant execute on function public.my_permissions() to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Immutable audit logging.
-- ---------------------------------------------------------------------------

create or replace function public.capture_audit_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_company uuid;
  actor_branch uuid;
  old_json jsonb;
  new_json jsonb;
  entity text;
begin
  old_json := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end;
  new_json := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end;

  actor_company := coalesce(
    nullif(new_json ->> 'company_id', '')::uuid,
    nullif(old_json ->> 'company_id', '')::uuid,
    case when tg_table_name = 'companies' then
      coalesce(nullif(new_json ->> 'id', '')::uuid, nullif(old_json ->> 'id', '')::uuid)
    end,
    public.current_company_id()
  );

  -- Shared permission and system-role seeds are global, not tenant events.
  if actor_company is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  actor_branch := coalesce(
    nullif(new_json ->> 'branch_id', '')::uuid,
    nullif(old_json ->> 'branch_id', '')::uuid,
    public.current_branch_id()
  );
  entity := coalesce(new_json ->> 'id', old_json ->> 'id');

  insert into public.audit_logs (
    company_id, branch_id, actor_id, action, entity_type, entity_id,
    old_data, new_data, metadata
  ) values (
    actor_company, actor_branch, auth.uid(), lower(tg_op), tg_table_name, entity,
    old_json, new_json, jsonb_build_object('schema', tg_table_schema)
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;

create or replace function public.log_export(entity text, details jsonb default '{}')
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or entity !~ '^[a-z_]{1,40}$' then
    raise exception 'not authorized';
  end if;

  insert into public.audit_logs (
    company_id, branch_id, actor_id, action, entity_type, metadata
  ) values (
    public.current_company_id(), public.current_branch_id(), auth.uid(),
    'export', entity, coalesce(details, '{}')
  );
end
$$;

create or replace function public.prevent_audit_log_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'audit logs are append-only';
end
$$;

revoke all on function public.capture_audit_event() from public, anon, authenticated;
revoke all on function public.log_export(text, jsonb) from public, anon;
revoke all on function public.prevent_audit_log_mutation() from public, anon, authenticated;
grant execute on function public.log_export(text, jsonb) to authenticated;

create trigger prevent_audit_log_changes
before update or delete on public.audit_logs
for each row execute function public.prevent_audit_log_mutation();

-- Add timestamps and audit hooks to every new mutable entity. Existing Phase 1
-- audit triggers automatically use the replaced capture_audit_event function.
do $$
declare table_name text;
begin
  foreach table_name in array array[
    'branches', 'departments', 'products', 'quotations', 'payments', 'expenses'
  ] loop
    execute format(
      'create trigger set_%I_updated_at before update on public.%I for each row execute function public.set_updated_at()',
      table_name, table_name
    );
  end loop;

  foreach table_name in array array[
    'companies', 'branches', 'permissions', 'role_permissions', 'departments',
    'products', 'quotations', 'quotation_items', 'payments', 'expenses'
  ] loop
    execute format(
      'create trigger audit_%I after insert or update or delete on public.%I for each row execute function public.capture_audit_event()',
      table_name, table_name
    );
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 9. Row Level Security and least-privilege policies.
-- ---------------------------------------------------------------------------

alter table public.branches enable row level security;
alter table public.departments enable row level security;
alter table public.products enable row level security;
alter table public.quotations enable row level security;
alter table public.quotation_items enable row level security;
alter table public.payments enable row level security;
alter table public.expenses enable row level security;

revoke all on table public.branches from anon;
revoke all on table public.departments from anon;
revoke all on table public.products from anon;
revoke all on table public.quotations from anon;
revoke all on table public.quotation_items from anon;
revoke all on table public.payments from anon;
revoke all on table public.expenses from anon;

grant select, insert, update, delete on table public.branches to authenticated;
grant select, insert, update, delete on table public.departments to authenticated;
grant select, insert, update, delete on table public.products to authenticated;
grant select, insert, update, delete on table public.quotations to authenticated;
grant select, insert, update, delete on table public.quotation_items to authenticated;
grant select, insert, update, delete on table public.payments to authenticated;
grant select, insert, update, delete on table public.expenses to authenticated;
grant usage, select on all sequences in schema public to authenticated;

create policy branch_select on public.branches
for select to authenticated
using (company_id = public.current_company_id());

create policy branch_manage on public.branches
for all to authenticated
using (company_id = public.current_company_id() and public.has_permission('settings.manage'))
with check (company_id = public.current_company_id() and public.has_permission('settings.manage'));

create policy department_select on public.departments
for select to authenticated
using (company_id = public.current_company_id() and public.has_permission('hr.view'));

create policy department_manage on public.departments
for all to authenticated
using (company_id = public.current_company_id() and public.has_permission('hr.manage'))
with check (company_id = public.current_company_id() and public.has_permission('hr.manage'));

create policy product_select on public.products
for select to authenticated
using (
  company_id = public.current_company_id()
  and (
    public.has_permission('sales.view')
    or public.has_permission('finance.view')
    or public.has_permission('shipping.view')
  )
);

create policy product_manage on public.products
for all to authenticated
using (company_id = public.current_company_id() and public.has_permission('sales.manage'))
with check (company_id = public.current_company_id() and public.has_permission('sales.manage'));

create policy quotation_select on public.quotations
for select to authenticated
using (
  company_id = public.current_company_id()
  and (public.has_permission('sales.view') or public.has_permission('finance.view'))
);

create policy quotation_manage on public.quotations
for all to authenticated
using (company_id = public.current_company_id() and public.has_permission('sales.manage'))
with check (company_id = public.current_company_id() and public.has_permission('sales.manage'));

create policy quotation_item_select on public.quotation_items
for select to authenticated
using (
  company_id = public.current_company_id()
  and (public.has_permission('sales.view') or public.has_permission('finance.view'))
);

create policy quotation_item_manage on public.quotation_items
for all to authenticated
using (company_id = public.current_company_id() and public.has_permission('sales.manage'))
with check (company_id = public.current_company_id() and public.has_permission('sales.manage'));

create policy payment_select on public.payments
for select to authenticated
using (company_id = public.current_company_id() and public.has_permission('finance.view'));

create policy payment_manage on public.payments
for all to authenticated
using (company_id = public.current_company_id() and public.has_permission('finance.manage'))
with check (company_id = public.current_company_id() and public.has_permission('finance.manage'));

create policy expense_select on public.expenses
for select to authenticated
using (company_id = public.current_company_id() and public.has_permission('finance.view'));

create policy expense_manage on public.expenses
for all to authenticated
using (company_id = public.current_company_id() and public.has_permission('finance.manage'))
with check (company_id = public.current_company_id() and public.has_permission('finance.manage'));

-- Replace the Phase 1 file metadata policy with visibility-aware controls.
drop policy file_select on public.uploaded_files;
drop policy file_write on public.uploaded_files;

create policy uploaded_file_select on public.uploaded_files
for select to authenticated
using (
  company_id = public.current_company_id()
  and (
    visibility = 'company'
    or uploaded_by = auth.uid()
    or public.has_permission('settings.manage')
  )
);

create policy uploaded_file_insert on public.uploaded_files
for insert to authenticated
with check (
  company_id = public.current_company_id()
  and uploaded_by = auth.uid()
  and (
    bucket <> 'erp-documents'
    or (
      (storage.foldername(path))[1] = company_id::text
      and (storage.foldername(path))[2] = auth.uid()::text
    )
  )
);

create policy uploaded_file_update on public.uploaded_files
for update to authenticated
using (
  company_id = public.current_company_id()
  and (uploaded_by = auth.uid() or public.has_permission('settings.manage'))
)
with check (
  company_id = public.current_company_id()
  and (uploaded_by = auth.uid() or public.has_permission('settings.manage'))
  and (
    bucket <> 'erp-documents'
    or (
      (storage.foldername(path))[1] = company_id::text
      and (
        public.has_permission('settings.manage')
        or (storage.foldername(path))[2] = auth.uid()::text
      )
    )
  )
);

create policy uploaded_file_delete on public.uploaded_files
for delete to authenticated
using (
  company_id = public.current_company_id()
  and (uploaded_by = auth.uid() or public.has_permission('settings.manage'))
);

-- Storage object paths are `{company_id}/{uploader_id}/...`. Metadata decides
-- whether other company members may read an object.
drop policy tenant_file_read on storage.objects;
drop policy tenant_file_insert on storage.objects;
drop policy tenant_file_update on storage.objects;
drop policy tenant_file_delete on storage.objects;

create policy company_file_read on storage.objects
for select to authenticated
using (
  bucket_id = 'erp-documents'
  and (storage.foldername(name))[1] = public.current_company_id()::text
  and exists (
    select 1
    from public.uploaded_files f
    where f.bucket = bucket_id
      and f.path = name
      and f.company_id = public.current_company_id()
      and (
        f.visibility = 'company'
        or f.uploaded_by = auth.uid()
        or public.has_permission('settings.manage')
      )
  )
);

create policy company_file_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'erp-documents'
  and (storage.foldername(name))[1] = public.current_company_id()::text
  and (storage.foldername(name))[2] = auth.uid()::text
);

create policy company_file_update on storage.objects
for update to authenticated
using (
  bucket_id = 'erp-documents'
  and exists (
    select 1 from public.uploaded_files f
    where f.bucket = bucket_id and f.path = name
      and f.company_id = public.current_company_id()
      and (f.uploaded_by = auth.uid() or public.has_permission('settings.manage'))
  )
)
with check (
  bucket_id = 'erp-documents'
  and (storage.foldername(name))[1] = public.current_company_id()::text
);

create policy company_file_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'erp-documents'
  and exists (
    select 1 from public.uploaded_files f
    where f.bucket = bucket_id and f.path = name
      and f.company_id = public.current_company_id()
      and (f.uploaded_by = auth.uid() or public.has_permission('settings.manage'))
  )
);

-- ---------------------------------------------------------------------------
-- 10. Query indexes and schema assertions.
-- ---------------------------------------------------------------------------

create index branches_company_active_idx on public.branches(company_id, is_active);
create index departments_company_branch_idx on public.departments(company_id, branch_id);
create index employees_company_branch_department_idx on public.employees(company_id, branch_id, department_id);
create index customers_company_name_idx on public.customers(company_id, name);
create index products_company_name_idx on public.products(company_id, name);
create index quotations_company_status_date_idx on public.quotations(company_id, status, quotation_date desc);
create index quotation_items_quote_idx on public.quotation_items(quotation_id);
create index sales_orders_company_status_date_idx on public.sales_orders(company_id, status, order_date desc);
create index invoices_company_status_due_idx on public.invoices(company_id, status, due_date);
create index payments_company_date_idx on public.payments(company_id, payment_date desc);
create index payments_invoice_idx on public.payments(invoice_id) where invoice_id is not null;
create index expenses_company_status_date_idx on public.expenses(company_id, status, expense_date desc);
create index shipments_company_status_eta_idx on public.shipments(company_id, status, estimated_delivery);
create index audit_logs_company_created_idx on public.audit_logs(company_id, created_at desc);
create index audit_logs_entity_idx on public.audit_logs(company_id, entity_type, entity_id);
create index uploaded_files_company_entity_idx on public.uploaded_files(company_id, entity_type, entity_id);

do $$
declare table_name text;
declare rls_enabled boolean;
begin
  foreach table_name in array array[
    'companies', 'branches', 'profiles', 'roles', 'permissions', 'departments',
    'employees', 'customers', 'products', 'sales_orders', 'quotations',
    'invoices', 'payments', 'expenses', 'shipments', 'audit_logs', 'uploaded_files'
  ] loop
    select c.relrowsecurity into rls_enabled
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = table_name;

    if not coalesce(rls_enabled, false) then
      raise exception 'RLS is not enabled on public.%', table_name;
    end if;
  end loop;
end $$;

commit;
