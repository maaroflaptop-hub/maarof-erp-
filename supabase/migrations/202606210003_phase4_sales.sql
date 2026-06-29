begin;

-- Phase 4: Sales lifecycle, tenant-scoped ownership, protected estimation data,
-- atomic quotation conversion, and shared Finance/Shipping handoffs.

create type public.quotation_status as enum ('draft','sent','accepted','rejected','expired','converted','cancelled');
create type public.sales_order_status as enum ('draft','confirmed','partially_fulfilled','fulfilled','cancelled');
create type public.finance_handoff_status as enum ('pending','ready','invoiced','partially_paid','paid');
create type public.shipping_handoff_status as enum ('not_required','ready','processing','partially_shipped','shipped','delivered');

-- ---------------------------------------------------------------------------
-- 1. Evolve commercial master data rather than duplicating it.
-- ---------------------------------------------------------------------------

alter table public.customers rename column customer_number to customer_code;
alter table public.customers rename column name to legal_name;
alter table public.customers rename column contact_name to contact_person;
alter table public.customers rename column tax_number to tax_registration_no;
alter table public.customers rename column payment_terms_days to payment_terms;
alter table public.customers drop constraint if exists customers_customer_type_check;
update public.customers set customer_type = case when customer_type = 'individual' then 'individual' else 'company' end;
alter table public.customers
  alter column customer_type set default 'company',
  alter column credit_limit drop not null,
  add column display_name text,
  add column alternate_phone text,
  add column currency_code char(3) not null default 'QAR',
  add column notes text,
  add column assigned_sales_user_id uuid references auth.users(id) on delete set null,
  add constraint customer_type_valid check (customer_type in ('company','individual')),
  add constraint customer_currency_valid check (currency_code ~ '^[A-Z]{3}$');
update public.customers set display_name = legal_name where display_name is null;
alter table public.customers alter column display_name set not null;

alter table public.opportunities rename to leads;
alter table public.leads rename column opportunity_number to lead_code;
alter table public.leads rename column name to company_name;
alter table public.leads rename column expected_value to estimated_value;
alter table public.leads rename column owner_id to assigned_sales_user_id;
alter table public.leads alter column customer_id drop not null;
alter table public.leads
  add column contact_name text,
  add column email text,
  add column phone text,
  add column source text,
  add column currency_code char(3) not null default 'QAR',
  add column notes text,
  add column lost_reason text,
  add unique (id, company_id),
  add constraint lead_currency_valid check (currency_code ~ '^[A-Z]{3}$');
update public.leads set stage = case lower(stage)
  when 'contacted' then 'contacted' when 'qualified' then 'qualified'
  when 'proposal' then 'proposal' when 'won' then 'won' when 'lost' then 'lost' else 'new' end;
alter table public.leads add constraint lead_stage_valid check (stage in ('new','contacted','qualified','proposal','won','lost'));
alter table public.leads drop column probability;
alter table public.leads drop column status;

alter table public.sales_orders rename column opportunity_id to lead_id;

alter table public.products
  add column currency_code char(3) not null default 'QAR',
  add column requires_shipping boolean not null default true,
  add column inventory_item_id uuid,
  add constraint catalog_currency_valid check (currency_code ~ '^[A-Z]{3}$'),
  add constraint catalog_inventory_link_fk foreign key (inventory_item_id, company_id)
    references public.products(id, company_id) on delete set null (inventory_item_id);
update public.products set requires_shipping = product_type <> 'service';

-- ---------------------------------------------------------------------------
-- 2. Normalize quotation and order documents.
-- ---------------------------------------------------------------------------

alter table public.quotations rename column quotation_number to quotation_no;
alter table public.quotations rename column currency to currency_code;
alter table public.quotations rename column total to grand_total;
alter table public.quotations rename column terms to terms_and_conditions;
alter table public.quotations rename column sales_owner_id to assigned_sales_user_id;
alter table public.quotations alter column customer_id drop not null;
alter table public.quotations alter column status drop default;
alter table public.quotations alter column status type public.quotation_status using (
  case status::text when 'approved' then 'accepted' when 'rejected' then 'rejected'
    when 'cancelled' then 'cancelled' else 'draft' end::public.quotation_status
);
alter table public.quotations alter column status set default 'draft';
alter table public.quotations
  add column lead_id uuid,
  add column customer_snapshot jsonb not null default '{}',
  add column payment_terms integer not null default 30 check (payment_terms >= 0),
  add column billing_address_snapshot jsonb not null default '{}',
  add column shipping_address_snapshot jsonb not null default '{}',
  add column approved_at timestamptz,
  add column converted_sales_order_id uuid,
  add constraint quotation_lead_company_fk foreign key (lead_id, company_id)
    references public.leads(id, company_id) on delete set null (lead_id),
  add constraint quotation_party_required check (customer_id is not null or lead_id is not null);

alter table public.quotation_items rename column line_number to line_no;
alter table public.quotation_items rename column product_id to catalog_item_id;
alter table public.quotation_items
  add column item_snapshot jsonb not null default '{}',
  add column unit text not null default 'unit',
  add column discount_type text,
  add column discount_value numeric(14,3) not null default 0,
  add column line_tax numeric(14,2) not null default 0,
  add column line_total numeric(14,2) not null default 0,
  add column estimated_unit_cost numeric(14,2),
  add column estimated_line_cost numeric(14,2),
  add column margin_amount numeric(14,2),
  add column margin_percent numeric(8,3),
  add column updated_at timestamptz not null default now();
update public.quotation_items set discount_type = 'percent', discount_value = discount_rate;
alter table public.quotation_items drop column line_subtotal;
alter table public.quotation_items drop column discount_rate;
alter table public.quotation_items add column line_subtotal numeric(14,2) not null default 0;
alter table public.quotation_items
  add constraint quotation_discount_type_valid check (discount_type is null or discount_type in ('percent','fixed')),
  add constraint quotation_discount_value_valid check (discount_value >= 0),
  add constraint quotation_estimate_nonnegative check (estimated_unit_cost is null or estimated_unit_cost >= 0);

alter table public.sales_orders rename column order_number to sales_order_no;
alter table public.sales_orders rename column currency to currency_code;
alter table public.sales_orders rename column total to grand_total;
alter table public.sales_orders alter column status drop default;
alter table public.sales_orders alter column status type public.sales_order_status using (
  case status::text when 'approved' then 'confirmed' when 'closed' then 'fulfilled'
    when 'cancelled' then 'cancelled' else 'draft' end::public.sales_order_status
);
alter table public.sales_orders alter column status set default 'draft';
alter table public.sales_orders drop column grand_total;
alter table public.sales_orders
  add column expected_delivery_date date,
  add column customer_snapshot jsonb not null default '{}',
  add column payment_terms integer not null default 30 check (payment_terms >= 0),
  add column billing_address_snapshot jsonb not null default '{}',
  add column shipping_address_snapshot jsonb not null default '{}',
  add column discount_total numeric(14,2) not null default 0 check (discount_total >= 0),
  add column grand_total numeric(14,2) generated always as (subtotal - discount_total + tax_total) stored,
  add column finance_status public.finance_handoff_status not null default 'pending',
  add column shipping_status public.shipping_handoff_status not null default 'not_required',
  add column finance_ready_at timestamptz,
  add column shipping_ready_at timestamptz,
  add column confirmed_by uuid references auth.users(id) on delete set null,
  add column confirmed_at timestamptz,
  add column assigned_sales_user_id uuid references auth.users(id) on delete set null,
  add column notes text,
  add column terms_and_conditions text,
  add unique (quotation_id);

alter table public.sales_order_items rename column product_id to catalog_item_id;
alter table public.sales_order_items
  add column line_no integer,
  add column item_snapshot jsonb not null default '{}',
  add column unit text not null default 'unit',
  add column discount_value numeric(14,2) not null default 0,
  add column tax_rate numeric(6,3) not null default 0,
  add column line_subtotal numeric(14,2) not null default 0,
  add column line_tax numeric(14,2) not null default 0,
  add column requires_shipping boolean not null default true,
  add column updated_at timestamptz not null default now();
update public.sales_order_items set line_no = sequence_number from (
  select id, row_number() over (partition by sales_order_id order by created_at, id)::integer as sequence_number
  from public.sales_order_items
) numbered where public.sales_order_items.id = numbered.id;
alter table public.sales_order_items alter column line_no set not null;
alter table public.sales_order_items drop column line_total;
alter table public.sales_order_items add column line_total numeric(14,2) not null default 0;
alter table public.sales_order_items
  add unique (sales_order_id, line_no),
  add constraint order_item_discount_valid check (discount_value >= 0),
  add constraint order_item_tax_valid check (tax_rate between 0 and 100);

create table public.sales_order_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  sales_order_id uuid not null,
  event_type text not null,
  old_status text,
  new_status text,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint sales_event_order_company_fk foreign key (sales_order_id, company_id)
    references public.sales_orders(id, company_id) on delete cascade
);

create table public.sales_document_sequences (
  company_id uuid not null references public.companies(id) on delete cascade,
  document_type text not null,
  last_number bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (company_id, document_type)
);

alter table public.quotations
  add constraint quotation_converted_order_company_fk foreign key (converted_sales_order_id, company_id)
    references public.sales_orders(id, company_id) on delete set null (converted_sales_order_id);

-- ---------------------------------------------------------------------------
-- 3. Decimal calculations and header aggregation.
-- ---------------------------------------------------------------------------

create or replace function public.calculate_quotation_item()
returns trigger language plpgsql set search_path = public as $$
declare discount_amount numeric(14,2); net_selling numeric(14,2);
begin
  new.line_subtotal := round(new.quantity * new.unit_price, 2);
  if new.discount_type = 'percent' then
    if new.discount_value > 100 then raise exception 'percentage discount cannot exceed 100'; end if;
    discount_amount := round(new.line_subtotal * new.discount_value / 100, 2);
  elsif new.discount_type = 'fixed' then
    discount_amount := round(new.discount_value, 2);
  else discount_amount := 0;
  end if;
  if discount_amount > new.line_subtotal then raise exception 'discount cannot exceed line subtotal'; end if;
  net_selling := new.line_subtotal - discount_amount;
  new.line_tax := round(net_selling * new.tax_rate / 100, 2);
  new.line_total := net_selling + new.line_tax;
  if new.estimated_unit_cost is not null then
    new.estimated_line_cost := round(new.quantity * new.estimated_unit_cost, 2);
    new.margin_amount := net_selling - new.estimated_line_cost;
    new.margin_percent := case when net_selling = 0 then 0 else round(new.margin_amount / net_selling * 100, 3) end;
  else
    new.estimated_line_cost := null; new.margin_amount := null; new.margin_percent := null;
  end if;
  return new;
end $$;

create or replace function public.refresh_quotation_totals()
returns trigger language plpgsql security definer set search_path = public as $$
declare target_id uuid;
begin
  target_id := coalesce(new.quotation_id, old.quotation_id);
  update public.quotations q set
    subtotal = coalesce(x.subtotal,0), discount_total = coalesce(x.discount_total,0), tax_total = coalesce(x.tax_total,0)
  from (
    select quotation_id, sum(line_subtotal) subtotal,
      sum(line_subtotal - (line_total - line_tax)) discount_total, sum(line_tax) tax_total
    from public.quotation_items where quotation_id = target_id group by quotation_id
  ) x where q.id = target_id;
  if not found then update public.quotations set subtotal=0,discount_total=0,tax_total=0 where id=target_id; end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;

create trigger calculate_quotation_item_values before insert or update on public.quotation_items
for each row execute function public.calculate_quotation_item();
create trigger refresh_quotation_header after insert or update or delete on public.quotation_items
for each row execute function public.refresh_quotation_totals();
update public.quotation_items set quantity = quantity;

create or replace function public.calculate_sales_order_item()
returns trigger language plpgsql set search_path = public as $$
declare net_selling numeric(14,2);
begin
  new.line_subtotal := round(new.quantity * new.unit_price, 2);
  if new.discount_value > new.line_subtotal then raise exception 'discount cannot exceed line subtotal'; end if;
  net_selling := new.line_subtotal - new.discount_value;
  new.line_tax := round(net_selling * new.tax_rate / 100, 2);
  new.line_total := net_selling + new.line_tax;
  return new;
end $$;

create or replace function public.refresh_sales_order_totals()
returns trigger language plpgsql security definer set search_path = public as $$
declare target_id uuid;
begin
  target_id := coalesce(new.sales_order_id, old.sales_order_id);
  update public.sales_orders o set subtotal=coalesce(x.subtotal,0), discount_total=coalesce(x.discount_total,0), tax_total=coalesce(x.tax_total,0)
  from (
    select sales_order_id, sum(line_subtotal) subtotal,
      sum(line_subtotal - (line_total - line_tax)) discount_total, sum(line_tax) tax_total
    from public.sales_order_items where sales_order_id=target_id group by sales_order_id
  ) x where o.id=target_id;
  if not found then update public.sales_orders set subtotal=0,discount_total=0,tax_total=0 where id=target_id; end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;

create trigger calculate_sales_order_item_values before insert or update on public.sales_order_items
for each row execute function public.calculate_sales_order_item();
create trigger refresh_sales_order_header after insert or update or delete on public.sales_order_items
for each row execute function public.refresh_sales_order_totals();
update public.sales_order_items set quantity = quantity;

-- ---------------------------------------------------------------------------
-- 4. Ownership helpers and atomic workflow RPCs.
-- ---------------------------------------------------------------------------

create or replace function public.is_sales_owner(owner_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_permission('sales.manage') or owner_id = auth.uid()
$$;

create or replace function public.next_sales_document_number(kind text)
returns text language plpgsql security definer set search_path = public as $$
declare company uuid; next_value bigint; prefix text;
begin
  company := public.current_company_id();
  if company is null or not (public.has_permission('sales.create') or public.has_permission('sales.manage')) then raise exception 'not authorized'; end if;
  prefix := case kind when 'quotation' then 'QUO' when 'order' then 'SO' when 'customer' then 'CUS' when 'lead' then 'LEAD' else null end;
  if prefix is null then raise exception 'unsupported document type'; end if;
  insert into public.sales_document_sequences(company_id,document_type,last_number) values(company,kind,1)
  on conflict(company_id,document_type) do update set last_number=public.sales_document_sequences.last_number+1,updated_at=now()
  returning last_number into next_value;
  return prefix || '-' || to_char(current_date,'YYYY') || '-' || lpad(next_value::text,6,'0');
end $$;

create or replace function public.save_catalog_item(item_id uuid, payload jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare company uuid; result_id uuid; item_type text; shipping boolean;
begin
  company := public.current_company_id();
  if company is null or not public.has_permission('sales.manage') then raise exception 'not authorized'; end if;
  item_type := coalesce(payload->>'item_type','product');
  if item_type not in ('product','service','consumable') then raise exception 'invalid item type'; end if;
  shipping := case when item_type='service' then false else coalesce((payload->>'requires_shipping')::boolean,true) end;
  if item_id is null then
    insert into public.products(company_id,sku,name,description,product_type,category,unit_of_measure,sales_price,cost_price,tax_rate,currency_code,requires_shipping,is_active,created_by)
    values(company,payload->>'item_code',payload->>'name',nullif(payload->>'description',''),item_type,nullif(payload->>'category',''),coalesce(nullif(payload->>'unit',''),'unit'),
      coalesce((payload->>'selling_price')::numeric,0),coalesce((payload->>'estimated_cost')::numeric,0),coalesce((payload->>'tax_rate')::numeric,0),coalesce(payload->>'currency_code','QAR'),shipping,coalesce((payload->>'is_active')::boolean,true),auth.uid()) returning id into result_id;
  else
    update public.products set sku=payload->>'item_code',name=payload->>'name',description=nullif(payload->>'description',''),product_type=item_type,
      category=nullif(payload->>'category',''),unit_of_measure=coalesce(nullif(payload->>'unit',''),'unit'),sales_price=coalesce((payload->>'selling_price')::numeric,0),
      cost_price=coalesce((payload->>'estimated_cost')::numeric,0),tax_rate=coalesce((payload->>'tax_rate')::numeric,0),currency_code=coalesce(payload->>'currency_code','QAR'),
      requires_shipping=shipping,is_active=coalesce((payload->>'is_active')::boolean,true) where id=item_id and company_id=company returning id into result_id;
  end if;
  if result_id is null then raise exception 'catalog item not found'; end if;
  return result_id;
end $$;

create or replace function public.sales_catalog(include_cost boolean default false)
returns table(id uuid,item_code text,item_type text,name text,description text,category text,unit text,selling_price numeric,estimated_cost numeric,tax_rate numeric,currency_code char(3),requires_shipping boolean,is_active boolean)
language sql stable security definer set search_path = public as $$
  select p.id,p.sku,p.product_type,p.name,p.description,p.category,p.unit_of_measure,p.sales_price,
    case when include_cost and (public.has_permission('sales.manage') or public.has_permission('finance.view')) then p.cost_price else null end,
    p.tax_rate,p.currency_code,p.requires_shipping,p.is_active from public.products p
  where p.company_id=public.current_company_id() and (public.has_permission('sales.view') or public.has_permission('finance.view') or public.has_permission('shipping.view'))
$$;

create or replace function public.save_quotation(quote_id uuid, payload jsonb, lines jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare company uuid; result_id uuid; owner uuid; quote_no text; customer_record public.customers; lead_record public.leads;
declare line jsonb; catalog public.products; line_index integer:=0; can_manage boolean;
begin
  company:=public.current_company_id(); can_manage:=public.has_permission('sales.manage');
  if company is null or not (public.has_permission('sales.create') or public.has_permission('sales.update') or can_manage) then raise exception 'not authorized'; end if;
  if lines is null or jsonb_typeof(lines) <> 'array' or jsonb_array_length(lines)=0 then raise exception 'at least one quotation line is required'; end if;
  owner:=coalesce(nullif(payload->>'assigned_sales_user_id','')::uuid,auth.uid());
  if not can_manage and owner<>auth.uid() then raise exception 'representatives can only assign themselves'; end if;
  if nullif(payload->>'customer_id','') is not null then select * into customer_record from public.customers where id=(payload->>'customer_id')::uuid and company_id=company; end if;
  if nullif(payload->>'lead_id','') is not null then select * into lead_record from public.leads where id=(payload->>'lead_id')::uuid and company_id=company; end if;
  if customer_record.id is null and lead_record.id is null then raise exception 'customer or lead is required'; end if;
  if quote_id is null then
    quote_no:=public.next_sales_document_number('quotation');
    insert into public.quotations(company_id,quotation_no,customer_id,lead_id,customer_snapshot,quotation_date,valid_until,currency_code,payment_terms,billing_address_snapshot,shipping_address_snapshot,status,assigned_sales_user_id,notes,terms_and_conditions,created_by)
    values(company,quote_no,customer_record.id,lead_record.id,
      case when customer_record.id is not null then jsonb_build_object('id',customer_record.id,'code',customer_record.customer_code,'legal_name',customer_record.legal_name,'display_name',customer_record.display_name,'contact_person',customer_record.contact_person,'email',customer_record.email,'phone',customer_record.phone) else jsonb_build_object('lead_id',lead_record.id,'company_name',lead_record.company_name,'contact_name',lead_record.contact_name,'email',lead_record.email,'phone',lead_record.phone) end,
      coalesce((payload->>'quotation_date')::date,current_date),nullif(payload->>'valid_until','')::date,coalesce(payload->>'currency_code','QAR'),coalesce((payload->>'payment_terms')::integer,30),
      coalesce(customer_record.billing_address,'{}'),coalesce(customer_record.shipping_address,'{}'),'draft',owner,nullif(payload->>'notes',''),nullif(payload->>'terms_and_conditions',''),auth.uid()) returning id into result_id;
  else
    select q.id,q.quotation_no,q.assigned_sales_user_id into result_id,quote_no,owner from public.quotations q where q.id=quote_id and q.company_id=company and q.status in ('draft','rejected') for update;
    if result_id is null or (not can_manage and owner<>auth.uid()) then raise exception 'quotation is locked or unavailable'; end if;
    update public.quotations set customer_id=customer_record.id,lead_id=lead_record.id,
      customer_snapshot=case when customer_record.id is not null then jsonb_build_object('id',customer_record.id,'code',customer_record.customer_code,'legal_name',customer_record.legal_name,'display_name',customer_record.display_name,'contact_person',customer_record.contact_person,'email',customer_record.email,'phone',customer_record.phone) else jsonb_build_object('lead_id',lead_record.id,'company_name',lead_record.company_name,'contact_name',lead_record.contact_name,'email',lead_record.email,'phone',lead_record.phone) end,
      quotation_date=coalesce((payload->>'quotation_date')::date,current_date),valid_until=nullif(payload->>'valid_until','')::date,currency_code=coalesce(payload->>'currency_code','QAR'),payment_terms=coalesce((payload->>'payment_terms')::integer,30),
      billing_address_snapshot=coalesce(customer_record.billing_address,'{}'),shipping_address_snapshot=coalesce(customer_record.shipping_address,'{}'),assigned_sales_user_id=coalesce(nullif(payload->>'assigned_sales_user_id','')::uuid,owner),notes=nullif(payload->>'notes',''),terms_and_conditions=nullif(payload->>'terms_and_conditions','') where id=result_id;
    delete from public.quotation_items where quotation_id=result_id;
  end if;
  for line in select value from jsonb_array_elements(lines) loop
    line_index:=line_index+1; catalog:=null;
    if nullif(line->>'catalog_item_id','') is not null then select * into catalog from public.products where id=(line->>'catalog_item_id')::uuid and company_id=company and is_active=true; end if;
    if catalog.id is null and coalesce(nullif(line->>'description',''),'')='' then raise exception 'line description is required'; end if;
    insert into public.quotation_items(company_id,quotation_id,catalog_item_id,line_no,item_snapshot,description,unit,quantity,unit_price,discount_type,discount_value,tax_rate,estimated_unit_cost)
    values(company,result_id,catalog.id,line_index,
      case when catalog.id is null then '{}' else jsonb_build_object('id',catalog.id,'item_code',catalog.sku,'name',catalog.name,'item_type',catalog.product_type,'requires_shipping',catalog.requires_shipping) end,
      coalesce(nullif(line->>'description',''),catalog.name),coalesce(nullif(line->>'unit',''),catalog.unit_of_measure,'unit'),
      (line->>'quantity')::numeric,coalesce(nullif(line->>'unit_price','')::numeric,catalog.sales_price),nullif(line->>'discount_type',''),coalesce((line->>'discount_value')::numeric,0),coalesce(nullif(line->>'tax_rate','')::numeric,catalog.tax_rate,0),
      case when catalog.id is not null then catalog.cost_price when can_manage then nullif(line->>'estimated_unit_cost','')::numeric else null end);
  end loop;
  return result_id;
end $$;

create or replace function public.transition_quotation(quote_id uuid,new_status public.quotation_status)
returns public.quotations language plpgsql security definer set search_path=public as $$
declare quote public.quotations; can_manage boolean;
begin
  can_manage:=public.has_permission('sales.manage');
  select * into quote from public.quotations where id=quote_id and company_id=public.current_company_id() for update;
  if quote.id is null or (not can_manage and quote.assigned_sales_user_id<>auth.uid()) then raise exception 'not authorized'; end if;
  if new_status='converted' then raise exception 'use quotation conversion'; end if;
  if new_status='sent' and quote.status<>'draft' then raise exception 'only draft quotations can be sent'; end if;
  if new_status in ('accepted','rejected') and (not can_manage or quote.status<>'sent') then raise exception 'manager approval is required'; end if;
  if new_status='expired' and (not can_manage or quote.status not in ('draft','sent')) then raise exception 'manager action is required'; end if;
  if new_status='draft' and quote.status<>'rejected' then raise exception 'only rejected quotations can return to draft'; end if;
  if new_status='cancelled' and quote.status in ('converted','cancelled') then raise exception 'quotation cannot be cancelled'; end if;
  update public.quotations set status=new_status,approved_by=case when new_status='accepted' then auth.uid() else approved_by end,approved_at=case when new_status='accepted' then now() else approved_at end where id=quote_id returning * into quote;
  return quote;
end $$;

create or replace function public.convert_quotation_to_order(quote_id uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare quote public.quotations; order_id uuid; order_no text;
begin
  if not public.has_permission('sales.approve') then raise exception 'not authorized'; end if;
  select * into quote from public.quotations where id=quote_id and company_id=public.current_company_id() for update;
  if quote.id is null then raise exception 'quotation not found'; end if;
  if quote.converted_sales_order_id is not null then raise exception 'quotation is already converted'; end if;
  if quote.status<>'accepted' then raise exception 'only accepted quotations can be converted'; end if;
  if quote.customer_id is null then raise exception 'convert the lead to a customer before creating an order'; end if;
  order_no:=public.next_sales_document_number('order');
  insert into public.sales_orders(company_id,branch_id,sales_order_no,quotation_id,customer_id,lead_id,customer_snapshot,order_date,currency_code,payment_terms,billing_address_snapshot,shipping_address_snapshot,subtotal,discount_total,tax_total,status,finance_status,shipping_status,assigned_sales_user_id,notes,terms_and_conditions,created_by)
  values(quote.company_id,quote.branch_id,order_no,quote.id,quote.customer_id,quote.lead_id,quote.customer_snapshot,current_date,quote.currency_code,quote.payment_terms,quote.billing_address_snapshot,quote.shipping_address_snapshot,quote.subtotal,quote.discount_total,quote.tax_total,'draft','pending','not_required',quote.assigned_sales_user_id,quote.notes,quote.terms_and_conditions,auth.uid()) returning id into order_id;
  insert into public.sales_order_items(company_id,sales_order_id,line_no,catalog_item_id,item_snapshot,description,unit,quantity,unit_price,discount_value,tax_rate,requires_shipping)
  select qi.company_id,order_id,qi.line_no,qi.catalog_item_id,qi.item_snapshot,qi.description,qi.unit,qi.quantity,qi.unit_price,
    qi.line_subtotal-(qi.line_total-qi.line_tax),qi.tax_rate,coalesce((qi.item_snapshot->>'requires_shipping')::boolean,false)
  from public.quotation_items qi where qi.quotation_id=quote.id order by qi.line_no;
  update public.quotations set status='converted',converted_sales_order_id=order_id where id=quote.id;
  insert into public.sales_order_events(company_id,sales_order_id,event_type,old_status,new_status,notes,created_by)
  values(quote.company_id,order_id,'quotation_converted','accepted','draft','Created from '||quote.quotation_no,auth.uid());
  return order_id;
end $$;

create or replace function public.confirm_sales_order(order_id uuid)
returns public.sales_orders language plpgsql security definer set search_path=public as $$
declare target public.sales_orders; needs_shipping boolean;
begin
  if not public.has_permission('sales.approve') then raise exception 'not authorized'; end if;
  select * into target from public.sales_orders where id=order_id and company_id=public.current_company_id() for update;
  if target.id is null or target.status<>'draft' then raise exception 'only draft orders can be confirmed'; end if;
  select exists(select 1 from public.sales_order_items where sales_order_id=order_id and requires_shipping) into needs_shipping;
  update public.sales_orders set status='confirmed',confirmed_by=auth.uid(),confirmed_at=now(),finance_status='ready',finance_ready_at=now(),shipping_status=case when needs_shipping then 'ready' else 'not_required' end,shipping_ready_at=case when needs_shipping then now() else null end where id=order_id returning * into target;
  insert into public.sales_order_events(company_id,sales_order_id,event_type,old_status,new_status,notes,created_by) values
    (target.company_id,target.id,'confirmed','draft','confirmed','Sales order confirmed',auth.uid()),
    (target.company_id,target.id,'finance_handoff','pending','ready','Ready for Finance',auth.uid());
  if needs_shipping then insert into public.sales_order_events(company_id,sales_order_id,event_type,old_status,new_status,notes,created_by)
    values(target.company_id,target.id,'shipping_handoff','not_required','ready','Ready for Shipping',auth.uid()); end if;
  return target;
end $$;

create or replace function public.cancel_sales_order(order_id uuid,reason text default null)
returns public.sales_orders language plpgsql security definer set search_path=public as $$
declare target public.sales_orders; prior_status text;
begin
  if not public.has_permission('sales.manage') then raise exception 'not authorized'; end if;
  select status::text into prior_status from public.sales_orders where id=order_id and company_id=public.current_company_id() for update;
  update public.sales_orders set status='cancelled' where id=order_id and company_id=public.current_company_id() and status in ('draft','confirmed') returning * into target;
  if target.id is null then raise exception 'order cannot be cancelled'; end if;
  insert into public.sales_order_events(company_id,sales_order_id,event_type,old_status,new_status,notes,created_by)
  values(target.company_id,target.id,'cancelled',prior_status,'cancelled',nullif(reason,''),auth.uid());
  return target;
end $$;

create or replace function public.update_sales_order_handoff(order_id uuid,new_finance_status public.finance_handoff_status default null,new_shipping_status public.shipping_handoff_status default null,note text default null)
returns public.sales_orders language plpgsql security definer set search_path=public as $$
declare target public.sales_orders; old_finance text; old_shipping text;
begin
  select * into target from public.sales_orders where id=order_id and company_id=public.current_company_id() and status in ('confirmed','partially_fulfilled','fulfilled') for update;
  if target.id is null then raise exception 'confirmed sales order not found'; end if;
  old_finance:=target.finance_status::text; old_shipping:=target.shipping_status::text;
  if new_finance_status is not null then
    if not public.has_permission('finance.manage') then raise exception 'finance permission required'; end if;
    update public.sales_orders set finance_status=new_finance_status where id=order_id returning * into target;
    insert into public.sales_order_events(company_id,sales_order_id,event_type,old_status,new_status,notes,created_by)
    values(target.company_id,target.id,'finance_status',old_finance,new_finance_status::text,nullif(note,''),auth.uid());
  end if;
  if new_shipping_status is not null then
    if not public.has_permission('shipping.manage') then raise exception 'shipping permission required'; end if;
    if target.shipping_status='not_required' then raise exception 'shipping is not required'; end if;
    update public.sales_orders set shipping_status=new_shipping_status,
      status=case when new_shipping_status='delivered' then 'fulfilled'::public.sales_order_status when new_shipping_status in ('partially_shipped','shipped') then 'partially_fulfilled'::public.sales_order_status else status end
    where id=order_id returning * into target;
    insert into public.sales_order_events(company_id,sales_order_id,event_type,old_status,new_status,notes,created_by)
    values(target.company_id,target.id,'shipping_status',old_shipping,new_shipping_status::text,nullif(note,''),auth.uid());
  end if;
  return target;
end $$;

create or replace function public.convert_lead_to_customer(lead_id uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare lead public.leads; result_id uuid;
begin
  select * into lead from public.leads where id=lead_id and company_id=public.current_company_id() for update;
  if lead.id is null or not public.is_sales_owner(lead.assigned_sales_user_id) then raise exception 'not authorized'; end if;
  if lead.stage not in ('qualified','won') then raise exception 'lead must be qualified or won'; end if;
  if lead.customer_id is not null then return lead.customer_id; end if;
  insert into public.customers(company_id,customer_code,customer_type,legal_name,display_name,contact_person,email,phone,currency_code,status,assigned_sales_user_id)
  values(lead.company_id,public.next_sales_document_number('customer'),'company',lead.company_name,lead.company_name,lead.contact_name,lead.email,lead.phone,lead.currency_code,'active',lead.assigned_sales_user_id) returning id into result_id;
  update public.leads set customer_id=result_id,stage='won' where id=lead.id;
  return result_id;
end $$;

create or replace function public.quotation_estimation(quote_id uuid)
returns table(line_no integer,description text,quantity numeric,unit_price numeric,estimated_unit_cost numeric,estimated_line_cost numeric,margin_amount numeric,margin_percent numeric,line_total numeric)
language sql stable security definer set search_path=public as $$
  select qi.line_no,qi.description,qi.quantity,qi.unit_price,qi.estimated_unit_cost,qi.estimated_line_cost,qi.margin_amount,qi.margin_percent,qi.line_total
  from public.quotation_items qi join public.quotations q on q.id=qi.quotation_id
  where qi.quotation_id=quote_id and q.company_id=public.current_company_id()
    and (public.has_permission('sales.manage') or public.has_permission('finance.view')) order by qi.line_no
$$;

-- ---------------------------------------------------------------------------
-- 5. RLS and column-level estimation protection.
-- ---------------------------------------------------------------------------

alter table public.sales_order_events enable row level security;
alter table public.sales_document_sequences enable row level security;

drop policy if exists customer_select on public.customers;
drop policy if exists customer_write on public.customers;
drop policy if exists opportunity_select on public.leads;
drop policy if exists opportunity_write on public.leads;
drop policy if exists product_select on public.products;
drop policy if exists product_manage on public.products;
drop policy if exists quotation_select on public.quotations;
drop policy if exists quotation_manage on public.quotations;
drop policy if exists quotation_item_select on public.quotation_items;
drop policy if exists quotation_item_manage on public.quotation_items;
drop policy if exists sales_order_select on public.sales_orders;
drop policy if exists sales_order_write on public.sales_orders;
drop policy if exists sales_item_select on public.sales_order_items;
drop policy if exists sales_item_write on public.sales_order_items;

create policy customer_scoped_select on public.customers for select to authenticated using (
  company_id=public.current_company_id() and (
    public.has_permission('sales.manage') or assigned_sales_user_id=auth.uid()
    or (public.has_permission('finance.view') and exists(select 1 from public.sales_orders o where o.customer_id=public.customers.id and o.status in ('confirmed','partially_fulfilled','fulfilled')))
    or (public.has_permission('shipping.view') and exists(select 1 from public.sales_orders o join public.sales_order_items i on i.sales_order_id=o.id where o.customer_id=public.customers.id and o.status in ('confirmed','partially_fulfilled') and i.requires_shipping))
  )
);
create policy customer_sales_insert on public.customers for insert to authenticated with check (company_id=public.current_company_id() and public.has_permission('sales.create') and (public.has_permission('sales.manage') or assigned_sales_user_id=auth.uid()));
create policy customer_sales_update on public.customers for update to authenticated using (company_id=public.current_company_id() and public.is_sales_owner(assigned_sales_user_id)) with check (company_id=public.current_company_id() and public.is_sales_owner(assigned_sales_user_id));

create policy lead_scoped_select on public.leads for select to authenticated using (company_id=public.current_company_id() and public.is_sales_owner(assigned_sales_user_id));
create policy lead_sales_insert on public.leads for insert to authenticated with check (company_id=public.current_company_id() and public.has_permission('sales.create') and (public.has_permission('sales.manage') or assigned_sales_user_id=auth.uid()));
create policy lead_sales_update on public.leads for update to authenticated using (company_id=public.current_company_id() and public.is_sales_owner(assigned_sales_user_id)) with check (company_id=public.current_company_id() and public.is_sales_owner(assigned_sales_user_id));

create policy catalog_scoped_select on public.products for select to authenticated using (company_id=public.current_company_id() and (public.has_permission('sales.view') or public.has_permission('finance.view') or public.has_permission('shipping.view')));
create policy catalog_sales_manage on public.products for all to authenticated using (company_id=public.current_company_id() and public.has_permission('sales.manage')) with check (company_id=public.current_company_id() and public.has_permission('sales.manage'));

create policy quotation_scoped_select on public.quotations for select to authenticated using (company_id=public.current_company_id() and (public.has_permission('sales.manage') or assigned_sales_user_id=auth.uid() or public.has_permission('finance.view')));
create policy quotation_item_scoped_select on public.quotation_items for select to authenticated using (company_id=public.current_company_id() and exists(select 1 from public.quotations q where q.id=quotation_id and (public.has_permission('sales.manage') or q.assigned_sales_user_id=auth.uid() or public.has_permission('finance.view'))));

create policy order_scoped_select on public.sales_orders for select to authenticated using (
  company_id=public.current_company_id() and (
    public.has_permission('sales.manage') or assigned_sales_user_id=auth.uid()
    or (public.has_permission('finance.view') and status in ('confirmed','partially_fulfilled','fulfilled'))
    or (public.has_permission('shipping.view') and status in ('confirmed','partially_fulfilled') and shipping_status in ('ready','processing','partially_shipped','shipped'))
  )
);
create policy order_item_scoped_select on public.sales_order_items for select to authenticated using (
  company_id=public.current_company_id() and exists(select 1 from public.sales_orders o where o.id=sales_order_id and (
    public.has_permission('sales.manage') or o.assigned_sales_user_id=auth.uid()
    or (public.has_permission('finance.view') and o.status in ('confirmed','partially_fulfilled','fulfilled'))
    or (public.has_permission('shipping.view') and requires_shipping and o.status in ('confirmed','partially_fulfilled'))
  ))
);
create policy sales_event_scoped_select on public.sales_order_events for select to authenticated using (
  company_id=public.current_company_id() and exists(select 1 from public.sales_orders o where o.id=sales_order_id)
);
create policy audit_sales_select on public.audit_logs for select to authenticated using (
  company_id=public.current_company_id() and (
    public.has_permission('sales.manage')
    or (entity_type='quotations' and exists(select 1 from public.quotations q where q.id::text=entity_id and q.assigned_sales_user_id=auth.uid()))
    or (entity_type='quotation_items' and exists(select 1 from public.quotation_items qi join public.quotations q on q.id=qi.quotation_id where qi.id::text=entity_id and q.assigned_sales_user_id=auth.uid()))
    or (entity_type='sales_orders' and exists(select 1 from public.sales_orders o where o.id::text=entity_id and o.assigned_sales_user_id=auth.uid()))
    or (entity_type='sales_order_items' and exists(select 1 from public.sales_order_items oi join public.sales_orders o on o.id=oi.sales_order_id where oi.id::text=entity_id and o.assigned_sales_user_id=auth.uid()))
    or (entity_type='customers' and exists(select 1 from public.customers c where c.id::text=entity_id and c.assigned_sales_user_id=auth.uid()))
    or (entity_type='leads' and exists(select 1 from public.leads l where l.id::text=entity_id and l.assigned_sales_user_id=auth.uid()))
  )
);

revoke select on public.products from authenticated;
grant select(id,company_id,sku,name,description,product_type,category,unit_of_measure,barcode,sales_price,tax_rate,track_inventory,is_active,metadata,created_by,created_at,updated_at,currency_code,requires_shipping,inventory_item_id) on public.products to authenticated;
revoke select on public.quotation_items from authenticated;
grant select(id,company_id,quotation_id,catalog_item_id,line_no,item_snapshot,description,unit,quantity,unit_price,discount_type,discount_value,tax_rate,line_subtotal,line_tax,line_total,created_at,updated_at) on public.quotation_items to authenticated;
revoke insert,update,delete on public.quotations,public.quotation_items,public.sales_orders,public.sales_order_items from authenticated;
grant select on public.sales_order_events to authenticated;
revoke all on public.sales_document_sequences from authenticated,anon;

revoke all on function public.next_sales_document_number(text) from public,anon;
revoke all on function public.save_catalog_item(uuid,jsonb) from public,anon;
revoke all on function public.sales_catalog(boolean) from public,anon;
revoke all on function public.save_quotation(uuid,jsonb,jsonb) from public,anon;
revoke all on function public.transition_quotation(uuid,public.quotation_status) from public,anon;
revoke all on function public.convert_quotation_to_order(uuid) from public,anon;
revoke all on function public.confirm_sales_order(uuid) from public,anon;
revoke all on function public.cancel_sales_order(uuid,text) from public,anon;
revoke all on function public.update_sales_order_handoff(uuid,public.finance_handoff_status,public.shipping_handoff_status,text) from public,anon;
revoke all on function public.convert_lead_to_customer(uuid) from public,anon;
revoke all on function public.quotation_estimation(uuid) from public,anon;
grant execute on function public.next_sales_document_number(text) to authenticated;
grant execute on function public.save_catalog_item(uuid,jsonb) to authenticated;
grant execute on function public.sales_catalog(boolean) to authenticated;
grant execute on function public.save_quotation(uuid,jsonb,jsonb) to authenticated;
grant execute on function public.transition_quotation(uuid,public.quotation_status) to authenticated;
grant execute on function public.convert_quotation_to_order(uuid) to authenticated;
grant execute on function public.confirm_sales_order(uuid) to authenticated;
grant execute on function public.cancel_sales_order(uuid,text) to authenticated;
grant execute on function public.update_sales_order_handoff(uuid,public.finance_handoff_status,public.shipping_handoff_status,text) to authenticated;
grant execute on function public.convert_lead_to_customer(uuid) to authenticated;
grant execute on function public.quotation_estimation(uuid) to authenticated;

-- Sales representative role uses the existing permission catalogue.
insert into public.roles(company_id,name,display_name,description,is_system)
values(null,'sales_representative','Sales representative','Assigned commercial accounts and documents',true)
on conflict(company_id,name) do nothing;
insert into public.role_permissions(role_id,permission_id)
select r.id,p.id from public.roles r cross join public.permissions p where r.company_id is null and r.name='sales_representative'
and p.code in ('dashboard.view','sales.view','sales.create','sales.update','sales.export') on conflict do nothing;

-- Shared queues use the same order rows and inherit caller RLS.
create view public.finance_sales_order_queue with (security_invoker=true) as
select id,company_id,sales_order_no,customer_id,customer_snapshot,order_date,currency_code,payment_terms,subtotal,discount_total,tax_total,grand_total,finance_status,finance_ready_at
from public.sales_orders where status in ('confirmed','partially_fulfilled','fulfilled') and finance_status='ready';
create view public.shipping_sales_order_queue with (security_invoker=true) as
select id,company_id,sales_order_no,customer_id,customer_snapshot,expected_delivery_date,shipping_address_snapshot,shipping_status,shipping_ready_at,notes
from public.sales_orders where status in ('confirmed','partially_fulfilled') and shipping_status in ('ready','processing','partially_shipped','shipped');
grant select on public.finance_sales_order_queue,public.shipping_sales_order_queue to authenticated;

-- Update and audit triggers for evolved/new tables.
create trigger set_sales_order_events_updated_at_dummy before update on public.sales_document_sequences
for each row execute function public.set_updated_at();
create trigger set_quotation_items_updated_at before update on public.quotation_items for each row execute function public.set_updated_at();
create trigger set_sales_order_items_updated_at before update on public.sales_order_items for each row execute function public.set_updated_at();
create trigger audit_sales_order_events after insert or update or delete on public.sales_order_events for each row execute function public.capture_audit_event();

create index if not exists customers_company_status_name_idx on public.customers(company_id,status,display_name);
create index if not exists customers_sales_owner_idx on public.customers(company_id,assigned_sales_user_id) where status='active';
create index if not exists leads_company_stage_date_idx on public.leads(company_id,stage,expected_close_date);
create index if not exists leads_sales_owner_idx on public.leads(company_id,assigned_sales_user_id);
create index if not exists products_company_type_active_idx on public.products(company_id,product_type,is_active);
create index if not exists quotations_company_status_date_idx on public.quotations(company_id,status,quotation_date desc);
create index if not exists quotations_owner_idx on public.quotations(company_id,assigned_sales_user_id,status);
create index if not exists quotations_customer_idx on public.quotations(customer_id,quotation_date desc) where customer_id is not null;
create index if not exists sales_orders_company_status_date_idx on public.sales_orders(company_id,status,order_date desc);
create index if not exists sales_orders_finance_queue_idx on public.sales_orders(company_id,finance_status,finance_ready_at) where status in ('confirmed','partially_fulfilled','fulfilled');
create index if not exists sales_orders_shipping_queue_idx on public.sales_orders(company_id,shipping_status,shipping_ready_at) where status in ('confirmed','partially_fulfilled');
create index if not exists sales_order_events_order_created_idx on public.sales_order_events(sales_order_id,created_at desc);

commit;
