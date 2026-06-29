-- Kaashify ERP: tenant model, RBAC, business entities, RLS and auditing.
create extension if not exists pgcrypto;

create type public.record_status as enum ('draft', 'active', 'pending', 'approved', 'rejected', 'closed', 'cancelled');
create type public.invoice_status as enum ('draft', 'issued', 'partially_paid', 'paid', 'overdue', 'void');
create type public.shipment_status as enum ('draft', 'ready', 'in_transit', 'delivered', 'delayed', 'cancelled');

create table public.organizations (
  id uuid primary key default gen_random_uuid(), name text not null, slug text not null unique,
  currency char(3) not null default 'QAR', timezone text not null default 'Asia/Qatar',
  tax_registration_number text, settings jsonb not null default '{}', created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade, organization_id uuid not null references public.organizations(id) on delete restrict,
  full_name text not null, job_title text, phone text, avatar_path text, is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.roles (
  id uuid primary key default gen_random_uuid(), organization_id uuid references public.organizations(id) on delete cascade,
  name text not null, display_name text not null, description text, is_system boolean not null default false, created_at timestamptz not null default now(),
  unique nulls not distinct (organization_id, name)
);
create table public.permissions (
  id uuid primary key default gen_random_uuid(), code text not null unique, module text not null, action text not null, description text
);
create table public.role_permissions (
  role_id uuid not null references public.roles(id) on delete cascade, permission_id uuid not null references public.permissions(id) on delete cascade,
  primary key (role_id, permission_id)
);
create table public.user_roles (
  organization_id uuid not null references public.organizations(id) on delete cascade, user_id uuid not null references public.profiles(id) on delete cascade,
  role_id uuid not null references public.roles(id) on delete cascade, assigned_by uuid references auth.users(id), assigned_at timestamptz not null default now(),
  primary key (user_id, role_id)
);
create table public.audit_logs (
  id bigint generated always as identity primary key, organization_id uuid not null references public.organizations(id) on delete restrict,
  actor_id uuid references auth.users(id) on delete set null, action text not null, entity_type text not null, entity_id text,
  old_data jsonb, new_data jsonb, metadata jsonb not null default '{}', request_id uuid default gen_random_uuid(), created_at timestamptz not null default now()
);

create table public.employees (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  employee_number text not null, profile_id uuid references public.profiles(id) on delete set null, full_name text not null, work_email text,
  department text, job_title text, manager_id uuid references public.employees(id) on delete set null, hire_date date, base_salary numeric(14,2), status public.record_status not null default 'active',
  metadata jsonb not null default '{}', created_by uuid references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, employee_number), unique (organization_id, work_email)
);
create table public.leave_requests (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade, leave_type text not null, starts_on date not null, ends_on date not null,
  reason text, status public.record_status not null default 'pending', approved_by uuid references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint valid_leave_dates check (ends_on >= starts_on)
);
create table public.customers (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_number text not null, name text not null, tax_number text, email text, phone text, billing_address jsonb not null default '{}', shipping_address jsonb not null default '{}',
  credit_limit numeric(14,2) not null default 0, status public.record_status not null default 'active', created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, customer_number)
);
create table public.vendors (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  vendor_number text not null, name text not null, tax_number text, email text, phone text, address jsonb not null default '{}',
  status public.record_status not null default 'active', created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (organization_id, vendor_number)
);
create table public.accounts (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null, name text not null, account_type text not null check (account_type in ('asset','liability','equity','revenue','expense')),
  parent_id uuid references public.accounts(id), is_active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (organization_id, code)
);
create table public.invoices (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  invoice_number text not null, customer_id uuid not null references public.customers(id), issue_date date not null default current_date, due_date date not null,
  currency char(3) not null default 'QAR', subtotal numeric(14,2) not null default 0, tax_total numeric(14,2) not null default 0, total numeric(14,2) generated always as (subtotal + tax_total) stored,
  status public.invoice_status not null default 'draft', notes text, created_by uuid references auth.users(id), approved_by uuid references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, invoice_number), constraint valid_invoice_dates check (due_date >= issue_date), constraint nonnegative_invoice check (subtotal >= 0 and tax_total >= 0)
);
create table public.invoice_items (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id) on delete cascade, description text not null, quantity numeric(12,3) not null check (quantity > 0), unit_price numeric(14,2) not null check (unit_price >= 0),
  tax_rate numeric(6,3) not null default 0, line_total numeric(14,2) generated always as (quantity * unit_price) stored, created_at timestamptz not null default now()
);
create table public.opportunities (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  opportunity_number text not null, customer_id uuid not null references public.customers(id), name text not null, stage text not null,
  expected_value numeric(14,2) not null default 0, probability smallint not null default 0 check (probability between 0 and 100), expected_close_date date,
  owner_id uuid references auth.users(id), status public.record_status not null default 'active', created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (organization_id, opportunity_number)
);
create table public.sales_orders (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  order_number text not null, customer_id uuid not null references public.customers(id), opportunity_id uuid references public.opportunities(id), order_date date not null default current_date,
  currency char(3) not null default 'QAR', subtotal numeric(14,2) not null default 0, tax_total numeric(14,2) not null default 0, total numeric(14,2) generated always as (subtotal + tax_total) stored,
  status public.record_status not null default 'draft', created_by uuid references auth.users(id), approved_by uuid references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (organization_id, order_number)
);
create table public.sales_order_items (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  sales_order_id uuid not null references public.sales_orders(id) on delete cascade, sku text, description text not null, quantity numeric(12,3) not null check (quantity > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0), line_total numeric(14,2) generated always as (quantity * unit_price) stored, created_at timestamptz not null default now()
);
create table public.shipments (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  shipment_number text not null, sales_order_id uuid not null references public.sales_orders(id), carrier text, tracking_number text, ship_date date, estimated_delivery date, delivered_at timestamptz,
  destination jsonb not null default '{}', status public.shipment_status not null default 'draft', created_by uuid references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (organization_id, shipment_number)
);
create table public.report_definitions (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null, module text not null, definition jsonb not null default '{}', schedule text, is_active boolean not null default true,
  created_by uuid references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.file_records (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  bucket text not null, path text not null, entity_type text, entity_id uuid, mime_type text, size_bytes bigint,
  uploaded_by uuid references auth.users(id), created_at timestamptz not null default now(), unique (bucket, path)
);

-- Tenant and permission functions are SECURITY DEFINER to avoid policy recursion.
create or replace function public.current_organization_id() returns uuid language sql stable security definer set search_path = public as $$
  select organization_id from public.profiles where id = auth.uid() and is_active = true
$$;
create or replace function public.has_permission(required_code text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.user_roles ur join public.roles r on r.id = ur.role_id
    left join public.role_permissions rp on rp.role_id = r.id left join public.permissions p on p.id = rp.permission_id
    where ur.user_id = auth.uid() and ur.organization_id = public.current_organization_id() and (r.name = 'super_admin' or p.code = required_code or p.code = split_part(required_code,'.',1) || '.manage')
  )
$$;
create or replace function public.is_super_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles ur join public.roles r on r.id = ur.role_id where ur.user_id = auth.uid() and ur.organization_id = public.current_organization_id() and r.name = 'super_admin')
$$;
create or replace function public.my_permissions() returns table(code text) language sql stable security definer set search_path = public as $$
  select distinct case when r.name = 'super_admin' then '*' else p.code end
  from public.user_roles ur join public.roles r on r.id = ur.role_id
  left join public.role_permissions rp on rp.role_id = r.id left join public.permissions p on p.id = rp.permission_id
  where ur.user_id = auth.uid() and ur.organization_id = public.current_organization_id() and (r.name = 'super_admin' or p.code is not null)
$$;

create or replace function public.set_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
create or replace function public.capture_audit_event() returns trigger language plpgsql security definer set search_path = public as $$
declare actor_org uuid; old_json jsonb; new_json jsonb; entity text;
begin
  actor_org := coalesce((case when tg_op = 'DELETE' then old.organization_id else new.organization_id end), public.current_organization_id());
  -- Shared system roles have no tenant and are seeded outside an authenticated
  -- user session. Tenant audit rows must always retain an organization ID.
  if actor_org is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  old_json := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) else null end;
  new_json := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) else null end;
  entity := coalesce(new_json->>'id', old_json->>'id');
  insert into public.audit_logs(organization_id, actor_id, action, entity_type, entity_id, old_data, new_data)
  values (actor_org, auth.uid(), lower(tg_op), tg_table_name, entity, old_json, new_json);
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create or replace function public.log_export(entity text, details jsonb default '{}') returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or entity !~ '^[a-z_]{1,40}$' then raise exception 'not authorized'; end if;
  insert into public.audit_logs(organization_id, actor_id, action, entity_type, metadata) values (public.current_organization_id(), auth.uid(), 'export', entity, details);
end $$;

-- Grants and RLS. No application table is left without RLS.
revoke all on all tables in schema public from anon;
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.current_organization_id() to authenticated;
grant execute on function public.has_permission(text) to authenticated;
grant execute on function public.is_super_admin() to authenticated;
grant execute on function public.my_permissions() to authenticated;
grant execute on function public.log_export(text,jsonb) to authenticated;

alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.user_roles enable row level security;
alter table public.audit_logs enable row level security;
alter table public.employees enable row level security;
alter table public.leave_requests enable row level security;
alter table public.customers enable row level security;
alter table public.vendors enable row level security;
alter table public.accounts enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.opportunities enable row level security;
alter table public.sales_orders enable row level security;
alter table public.sales_order_items enable row level security;
alter table public.shipments enable row level security;
alter table public.report_definitions enable row level security;
alter table public.file_records enable row level security;

create policy org_select on public.organizations for select using (id = public.current_organization_id());
create policy org_update on public.organizations for update using (id = public.current_organization_id() and public.has_permission('settings.update')) with check (id = public.current_organization_id());
create policy profile_select on public.profiles for select using (organization_id = public.current_organization_id());
create policy profile_self_update on public.profiles for update using (id = auth.uid()) with check (id = auth.uid() and organization_id = public.current_organization_id());
create policy profile_admin_manage on public.profiles for all using (organization_id = public.current_organization_id() and public.has_permission('admin.manage')) with check (organization_id = public.current_organization_id());
create policy role_select on public.roles for select using (organization_id is null or organization_id = public.current_organization_id());
create policy role_manage on public.roles for all using (organization_id = public.current_organization_id() and public.has_permission('admin.manage')) with check (organization_id = public.current_organization_id());
create policy permission_select on public.permissions for select using (auth.uid() is not null);
create policy role_permission_select on public.role_permissions for select using (exists(select 1 from public.roles r where r.id = role_id and (r.organization_id is null or r.organization_id = public.current_organization_id())));
create policy role_permission_manage on public.role_permissions for all
  using (public.has_permission('admin.manage') and exists(select 1 from public.roles r where r.id = role_id and r.organization_id = public.current_organization_id()))
  with check (public.has_permission('admin.manage') and exists(select 1 from public.roles r where r.id = role_id and r.organization_id = public.current_organization_id()));
create policy user_role_select on public.user_roles for select using (organization_id = public.current_organization_id());
create policy user_role_manage on public.user_roles for all
  using (organization_id = public.current_organization_id() and public.has_permission('admin.manage'))
  with check (
    organization_id = public.current_organization_id() and public.has_permission('admin.manage') and
    exists(select 1 from public.roles r where r.id = role_id and (r.organization_id is null or r.organization_id = public.current_organization_id()) and (r.name <> 'super_admin' or public.is_super_admin()))
  );
create policy audit_select on public.audit_logs for select using (organization_id = public.current_organization_id() and public.has_permission('admin.view'));

-- Uniform tenant policies with module-level authorization.
create policy employee_select on public.employees for select using (organization_id = public.current_organization_id() and public.has_permission('hr.view'));
create policy employee_write on public.employees for all using (organization_id = public.current_organization_id() and public.has_permission('hr.manage')) with check (organization_id = public.current_organization_id() and public.has_permission('hr.manage'));
create policy leave_select on public.leave_requests for select using (organization_id = public.current_organization_id() and (public.has_permission('hr.view') or employee_id in (select id from public.employees where profile_id = auth.uid())));
create policy leave_write on public.leave_requests for all using (organization_id = public.current_organization_id() and public.has_permission('hr.manage')) with check (organization_id = public.current_organization_id());
create policy customer_select on public.customers for select using (organization_id = public.current_organization_id() and (public.has_permission('sales.view') or public.has_permission('finance.view')));
create policy customer_write on public.customers for all using (organization_id = public.current_organization_id() and public.has_permission('sales.manage')) with check (organization_id = public.current_organization_id());
create policy vendor_select on public.vendors for select using (organization_id = public.current_organization_id() and public.has_permission('finance.view'));
create policy vendor_write on public.vendors for all using (organization_id = public.current_organization_id() and public.has_permission('finance.manage')) with check (organization_id = public.current_organization_id());
create policy account_select on public.accounts for select using (organization_id = public.current_organization_id() and public.has_permission('finance.view'));
create policy account_write on public.accounts for all using (organization_id = public.current_organization_id() and public.has_permission('finance.manage')) with check (organization_id = public.current_organization_id());
create policy invoice_select on public.invoices for select using (organization_id = public.current_organization_id() and public.has_permission('finance.view'));
create policy invoice_write on public.invoices for all using (organization_id = public.current_organization_id() and public.has_permission('finance.manage')) with check (organization_id = public.current_organization_id());
create policy invoice_item_select on public.invoice_items for select using (organization_id = public.current_organization_id() and public.has_permission('finance.view'));
create policy invoice_item_write on public.invoice_items for all using (organization_id = public.current_organization_id() and public.has_permission('finance.manage')) with check (organization_id = public.current_organization_id());
create policy opportunity_select on public.opportunities for select using (organization_id = public.current_organization_id() and public.has_permission('sales.view'));
create policy opportunity_write on public.opportunities for all using (organization_id = public.current_organization_id() and public.has_permission('sales.manage')) with check (organization_id = public.current_organization_id());
create policy sales_order_select on public.sales_orders for select using (organization_id = public.current_organization_id() and (public.has_permission('sales.view') or public.has_permission('shipping.view')));
create policy sales_order_write on public.sales_orders for all using (organization_id = public.current_organization_id() and public.has_permission('sales.manage')) with check (organization_id = public.current_organization_id());
create policy sales_item_select on public.sales_order_items for select using (organization_id = public.current_organization_id() and (public.has_permission('sales.view') or public.has_permission('shipping.view')));
create policy sales_item_write on public.sales_order_items for all using (organization_id = public.current_organization_id() and public.has_permission('sales.manage')) with check (organization_id = public.current_organization_id());
create policy shipment_select on public.shipments for select using (organization_id = public.current_organization_id() and public.has_permission('shipping.view'));
create policy shipment_write on public.shipments for all using (organization_id = public.current_organization_id() and public.has_permission('shipping.manage')) with check (organization_id = public.current_organization_id());
create policy report_select on public.report_definitions for select using (organization_id = public.current_organization_id() and public.has_permission('reports.view'));
create policy report_write on public.report_definitions for all using (organization_id = public.current_organization_id() and public.has_permission('reports.manage')) with check (organization_id = public.current_organization_id());
create policy file_select on public.file_records for select using (organization_id = public.current_organization_id());
create policy file_write on public.file_records for all using (organization_id = public.current_organization_id() and uploaded_by = auth.uid()) with check (organization_id = public.current_organization_id() and uploaded_by = auth.uid());

-- Updated timestamps and append-only audit triggers.
do $$ declare tbl text; begin
  foreach tbl in array array['organizations','profiles','employees','leave_requests','customers','vendors','accounts','invoices','opportunities','sales_orders','shipments','report_definitions'] loop
    execute format('create trigger set_%I_updated_at before update on public.%I for each row execute function public.set_updated_at()', tbl, tbl);
  end loop;
  foreach tbl in array array['profiles','roles','user_roles','employees','leave_requests','customers','vendors','accounts','invoices','invoice_items','opportunities','sales_orders','sales_order_items','shipments','report_definitions','file_records'] loop
    execute format('create trigger audit_%I after insert or update or delete on public.%I for each row execute function public.capture_audit_event()', tbl, tbl);
  end loop;
end $$;

-- Private tenant documents: first path segment must be organization UUID.
insert into storage.buckets (id, name, public, file_size_limit) values ('erp-documents', 'erp-documents', false, 52428800) on conflict (id) do nothing;
create policy tenant_file_read on storage.objects for select to authenticated using (bucket_id = 'erp-documents' and (storage.foldername(name))[1] = public.current_organization_id()::text);
create policy tenant_file_insert on storage.objects for insert to authenticated with check (bucket_id = 'erp-documents' and (storage.foldername(name))[1] = public.current_organization_id()::text);
create policy tenant_file_update on storage.objects for update to authenticated using (bucket_id = 'erp-documents' and (storage.foldername(name))[1] = public.current_organization_id()::text) with check (bucket_id = 'erp-documents' and (storage.foldername(name))[1] = public.current_organization_id()::text);
create policy tenant_file_delete on storage.objects for delete to authenticated using (bucket_id = 'erp-documents' and (storage.foldername(name))[1] = public.current_organization_id()::text);

-- Seed shared permission catalogue and system roles.
insert into public.permissions(code,module,action,description)
select m || '.' || a, m, a, initcap(a) || ' ' || m from unnest(array['dashboard','hr','finance','sales','shipping','reports','settings','admin']) m cross join unnest(array['view','create','update','delete','approve','export','manage']) a
on conflict (code) do nothing;
insert into public.roles(organization_id,name,display_name,description,is_system) values
  (null,'super_admin','Super admin','Unrestricted tenant administration',true), (null,'finance_manager','Finance manager','Finance workflows and approvals',true),
  (null,'sales_manager','Sales manager','Sales and customer operations',true), (null,'hr_manager','HR manager','People operations',true),
  (null,'operations','Operations','Sales fulfilment and shipping',true), (null,'employee','Employee','Personal HR access',true), (null,'auditor','Auditor','Read-only cross-functional access',true)
on conflict (organization_id,name) do nothing;

insert into public.role_permissions(role_id, permission_id)
select r.id, p.id from public.roles r join public.permissions p on
  (r.name = 'finance_manager' and p.code in ('dashboard.view','finance.manage','sales.view','reports.view','reports.export')) or
  (r.name = 'sales_manager' and p.code in ('dashboard.view','sales.manage','finance.view','shipping.view','shipping.create','reports.view','reports.export')) or
  (r.name = 'hr_manager' and p.code in ('dashboard.view','hr.manage','reports.view','reports.export')) or
  (r.name = 'operations' and p.code in ('dashboard.view','sales.view','shipping.manage','reports.view')) or
  (r.name = 'employee' and p.code in ('dashboard.view')) or
  (r.name = 'auditor' and p.code in ('dashboard.view','hr.view','finance.view','sales.view','shipping.view','reports.view','reports.export','admin.view'))
where r.organization_id is null on conflict do nothing;
