-- Kaashify ERP Phase 5: Finance
-- Evolves the Phase 2 finance tables in place and keeps confirmed sales orders
-- as the shared source of truth for invoicing.

alter type public.invoice_status add value if not exists 'cancelled';

begin;

-- ---------------------------------------------------------------------------
-- 1. Normalize legacy Phase 2 finance tables without discarding data.
-- ---------------------------------------------------------------------------

alter table public.vendors rename column vendor_number to vendor_code;
alter table public.vendors rename column name to legal_name;
alter table public.vendors rename column tax_number to tax_registration_no;
alter table public.vendors
  add column display_name text,
  add column contact_person text,
  add column alternate_phone text,
  add column payment_terms integer check (payment_terms is null or payment_terms between 0 and 365),
  add column currency_code char(3) not null default 'QAR',
  add column notes text;
update public.vendors set display_name = legal_name where display_name is null;
alter table public.vendors alter column display_name set not null;

alter table public.invoices rename column invoice_number to invoice_no;
alter table public.invoices rename column issue_date to invoice_date;
alter table public.invoices rename column currency to currency_code;
alter table public.invoices rename column paid_total to amount_paid;
alter table public.invoices drop column balance_due;
alter table public.invoices drop column total;
alter table public.invoices
  alter column due_date drop not null,
  add column customer_snapshot jsonb not null default '{}',
  add column billing_address_snapshot jsonb not null default '{}',
  add column shipping_address_snapshot jsonb not null default '{}',
  add column payment_terms integer check (payment_terms is null or payment_terms between 0 and 365),
  add column discount_total numeric(14,2) not null default 0 check (discount_total >= 0 and discount_total <= subtotal),
  add column grand_total numeric(14,2) generated always as (subtotal - discount_total + tax_total) stored,
  add column balance_due numeric(14,2) generated always as (subtotal - discount_total + tax_total - amount_paid) stored,
  add column issued_by uuid references auth.users(id) on delete set null,
  add column issued_at timestamptz,
  add column terms_and_conditions text,
  add constraint invoice_amount_paid_valid check (amount_paid <= subtotal - discount_total + tax_total),
  add constraint invoice_due_date_valid check (due_date is null or due_date >= invoice_date);
update public.invoices i set
  customer_snapshot = jsonb_build_object('id', c.id, 'code', c.customer_code, 'legal_name', c.legal_name, 'display_name', c.display_name, 'contact_person', c.contact_person, 'email', c.email, 'phone', c.phone),
  billing_address_snapshot = coalesce(c.billing_address, '{}'),
  shipping_address_snapshot = coalesce(c.shipping_address, '{}'),
  payment_terms = c.payment_terms
from public.customers c where c.id = i.customer_id and c.company_id = i.company_id and i.customer_snapshot = '{}';
create unique index invoices_one_active_per_order_idx on public.invoices(sales_order_id)
where sales_order_id is not null and status not in ('void', 'cancelled');

alter table public.invoice_items rename column product_id to catalog_item_id;
alter table public.sales_order_items add constraint sales_order_items_id_company_unique unique(id, company_id);
alter table public.invoice_items drop column line_total;
alter table public.invoice_items
  add column line_no integer,
  add column sales_order_item_id uuid,
  add column item_snapshot jsonb not null default '{}',
  add column unit text not null default 'unit',
  add column discount_value numeric(14,2) not null default 0 check (discount_value >= 0),
  add column line_subtotal numeric(14,2) not null default 0 check (line_subtotal >= 0),
  add column line_tax numeric(14,2) not null default 0 check (line_tax >= 0),
  add column line_total numeric(14,2) not null default 0 check (line_total >= 0),
  add column updated_at timestamptz not null default now(),
  add constraint invoice_item_sales_line_company_fk foreign key (sales_order_item_id, company_id)
    references public.sales_order_items(id, company_id) on delete restrict;
with numbered as (
  select id, row_number() over (partition by invoice_id order by created_at, id)::integer line_no
  from public.invoice_items
)
update public.invoice_items i set
  line_no = n.line_no,
  line_subtotal = round(i.quantity * i.unit_price, 2),
  line_tax = round(i.quantity * i.unit_price * i.tax_rate / 100, 2),
  line_total = round(i.quantity * i.unit_price * (1 + i.tax_rate / 100), 2)
from numbered n where n.id = i.id;
alter table public.invoice_items alter column line_no set not null;
alter table public.invoice_items add constraint invoice_items_line_unique unique(invoice_id, line_no);

alter table public.payments rename column payment_number to payment_no;
alter table public.payments rename column currency to currency_code;
alter table public.payments rename column reference to reference_no;
alter table public.payments rename column invoice_id to legacy_invoice_id;
alter table public.payments alter column status drop default;
alter table public.payments alter column status type text using case when status::text = 'cancelled' then 'void' else 'posted' end;
alter table public.payments alter column status set default 'posted';
alter table public.payments
  add column vendor_id uuid,
  add column payment_type text not null default 'customer_receipt'
    check (payment_type in ('customer_receipt','vendor_payment','refund','adjustment')),
  add column bank_account_id uuid,
  add constraint payment_status_valid check (status in ('posted','void')),
  add constraint payment_vendor_company_fk foreign key (vendor_id, company_id)
    references public.vendors(id, company_id) on delete restrict;
update public.payments p set customer_id = i.customer_id
from public.invoices i where p.legacy_invoice_id = i.id and p.customer_id is null;
alter table public.payments add constraint payment_party_valid
  check ((customer_id is not null)::integer + (vendor_id is not null)::integer = 1);
alter table public.payments add constraint payments_id_company_unique unique(id, company_id);

alter table public.expenses rename column expense_number to expense_no;
alter table public.expenses rename column amount to subtotal;
alter table public.expenses rename column currency to currency_code;
alter table public.expenses rename column status to expense_status;
alter table public.expenses drop column total;
alter table public.expenses alter column expense_status drop default;
alter table public.expenses alter column expense_status type text using case
  when expense_status::text = 'approved' then 'approved'
  when expense_status::text = 'cancelled' then 'void'
  else 'draft' end;
alter table public.expenses alter column expense_status set default 'draft';
alter table public.expenses
  add column due_date date,
  add column amount_paid numeric(14,2) not null default 0 check (amount_paid >= 0),
  add column grand_total numeric(14,2) generated always as (subtotal + tax_total) stored,
  add column balance_due numeric(14,2) generated always as (subtotal + tax_total - amount_paid) stored,
  add column payment_status text not null default 'unpaid' check (payment_status in ('unpaid','partially_paid','paid','void')),
  add column reference_no text,
  add column approved_at timestamptz,
  add constraint expense_status_valid check (expense_status in ('draft','approved','posted','void')),
  add constraint expense_amount_paid_valid check (amount_paid <= subtotal + tax_total),
  add constraint expense_due_date_valid check (due_date is null or due_date >= expense_date);
alter table public.expenses add constraint expenses_id_company_unique unique(id, company_id);

create table public.payment_allocations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  payment_id uuid not null,
  invoice_id uuid,
  expense_id uuid,
  allocated_amount numeric(14,2) not null check (allocated_amount > 0),
  created_at timestamptz not null default now(),
  constraint payment_allocation_payment_company_fk foreign key (payment_id, company_id)
    references public.payments(id, company_id) on delete restrict,
  constraint payment_allocation_invoice_company_fk foreign key (invoice_id, company_id)
    references public.invoices(id, company_id) on delete restrict,
  constraint payment_allocation_expense_company_fk foreign key (expense_id, company_id)
    references public.expenses(id, company_id) on delete restrict,
  constraint payment_allocation_target_valid check ((invoice_id is not null)::integer + (expense_id is not null)::integer = 1),
  unique(payment_id, invoice_id),
  unique(payment_id, expense_id)
);

create table public.expense_receipts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  expense_id uuid not null,
  file_name text not null,
  storage_path text not null,
  mime_type text not null,
  file_size bigint not null check (file_size > 0 and file_size <= 10485760),
  uploaded_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint expense_receipt_expense_company_fk foreign key (expense_id, company_id)
    references public.expenses(id, company_id) on delete restrict,
  unique(storage_path)
);

create table public.finance_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  entity_type text not null check (entity_type in ('invoice','payment','expense','sales_order')),
  entity_id uuid not null,
  event_type text not null,
  old_status text,
  new_status text,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.finance_document_sequences (
  company_id uuid not null references public.companies(id) on delete cascade,
  document_type text not null check (document_type in ('invoice','payment','vendor','expense')),
  last_value bigint not null default 0,
  primary key(company_id, document_type)
);

-- ---------------------------------------------------------------------------
-- 2. Server-side finance transactions and centralized calculations.
-- ---------------------------------------------------------------------------

create or replace function public.next_finance_document_number(kind text)
returns text language plpgsql security definer set search_path = public as $$
declare company uuid := public.current_company_id(); next_value bigint; prefix text;
begin
  if company is null or kind not in ('invoice','payment','vendor','expense') then raise exception 'invalid finance document request'; end if;
  insert into public.finance_document_sequences(company_id,document_type,last_value) values(company,kind,1)
  on conflict(company_id,document_type) do update set last_value=public.finance_document_sequences.last_value+1
  returning last_value into next_value;
  prefix := case kind when 'invoice' then 'INV' when 'payment' then 'PAY' when 'vendor' then 'VEN' else 'EXP' end;
  return prefix || '-' || to_char(current_date,'YYYY') || '-' || lpad(next_value::text,6,'0');
end $$;

create or replace function public.refresh_sales_order_finance(target_order uuid)
returns void language plpgsql security definer set search_path = public as $$
declare next_status public.finance_handoff_status; old_status text;
begin
  select finance_status::text into old_status from public.sales_orders where id=target_order and company_id=public.current_company_id() for update;
  if not found then return; end if;
  if not exists(select 1 from public.invoices where sales_order_id=target_order and status not in ('void','cancelled','draft')) then next_status := 'ready';
  elsif exists(select 1 from public.invoices where sales_order_id=target_order and status not in ('void','cancelled','draft') and amount_paid>0 and balance_due>0) then next_status := 'partially_paid';
  elsif exists(select 1 from public.invoices where sales_order_id=target_order and status not in ('void','cancelled','draft') and balance_due>0) then next_status := 'invoiced';
  else next_status := 'paid'; end if;
  update public.sales_orders set finance_status=next_status where id=target_order;
  if old_status is distinct from next_status::text then
    insert into public.finance_events(company_id,entity_type,entity_id,event_type,old_status,new_status,created_by)
    values(public.current_company_id(),'sales_order',target_order,'finance_status',old_status,next_status::text,auth.uid());
  end if;
end $$;

create or replace function public.refresh_invoice_balance(target_invoice uuid)
returns void language plpgsql security definer set search_path = public as $$
declare invoice_record public.invoices%rowtype; paid numeric(14,2); next_status public.invoice_status;
begin
  select * into invoice_record from public.invoices where id=target_invoice and company_id=public.current_company_id() for update;
  if not found then raise exception 'invoice not found'; end if;
  select coalesce(sum(a.allocated_amount),0) into paid from public.payment_allocations a join public.payments p on p.id=a.payment_id
  where a.invoice_id=target_invoice and p.status='posted';
  if invoice_record.status in ('void','cancelled','draft') then next_status:=invoice_record.status;
  elsif paid >= invoice_record.grand_total then next_status:='paid';
  elsif paid > 0 then next_status:='partially_paid';
  elsif invoice_record.due_date is not null and invoice_record.due_date < current_date then next_status:='overdue';
  else next_status:='issued'; end if;
  update public.invoices set amount_paid=least(paid,grand_total),status=next_status where id=target_invoice;
  if invoice_record.sales_order_id is not null then perform public.refresh_sales_order_finance(invoice_record.sales_order_id); end if;
end $$;

create or replace function public.refresh_expense_balance(target_expense uuid)
returns void language plpgsql security definer set search_path = public as $$
declare expense_record public.expenses%rowtype; paid numeric(14,2); next_status text;
begin
  select * into expense_record from public.expenses where id=target_expense and company_id=public.current_company_id() for update;
  if not found then raise exception 'expense not found'; end if;
  select coalesce(sum(a.allocated_amount),0) into paid from public.payment_allocations a join public.payments p on p.id=a.payment_id
  where a.expense_id=target_expense and p.status='posted';
  if expense_record.expense_status='void' then next_status:='void';
  elsif paid >= expense_record.grand_total then next_status:='paid';
  elsif paid > 0 then next_status:='partially_paid'; else next_status:='unpaid'; end if;
  update public.expenses set amount_paid=least(paid,grand_total),payment_status=next_status where id=target_expense;
end $$;

create or replace function public.create_invoice_from_sales_order(order_id uuid, invoice_on date default current_date, due_on date default null, memo text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare source public.sales_orders%rowtype; result_id uuid; number text;
begin
  if not public.has_permission('finance.create') then raise exception 'not authorized'; end if;
  select * into source from public.sales_orders where id=order_id and company_id=public.current_company_id()
    and status in ('confirmed','partially_fulfilled','fulfilled') and finance_status in ('ready','invoiced','partially_paid','paid') for update;
  if not found then raise exception 'confirmed sales order not found'; end if;
  if exists(select 1 from public.invoices where sales_order_id=order_id and status not in ('void','cancelled')) then raise exception 'sales order already has an invoice'; end if;
  number:=public.next_finance_document_number('invoice');
  insert into public.invoices(company_id,branch_id,invoice_no,sales_order_id,customer_id,customer_snapshot,billing_address_snapshot,shipping_address_snapshot,
    invoice_date,due_date,currency_code,payment_terms,subtotal,discount_total,tax_total,amount_paid,status,notes,terms_and_conditions,created_by)
  values(source.company_id,source.branch_id,number,source.id,source.customer_id,source.customer_snapshot,source.billing_address_snapshot,source.shipping_address_snapshot,
    coalesce(invoice_on,current_date),coalesce(due_on,coalesce(invoice_on,current_date)+source.payment_terms),source.currency_code,source.payment_terms,
    source.subtotal,source.discount_total,source.tax_total,0,'draft',memo,source.terms_and_conditions,auth.uid()) returning id into result_id;
  insert into public.invoice_items(company_id,invoice_id,line_no,sales_order_item_id,catalog_item_id,item_snapshot,description,unit,quantity,unit_price,discount_value,tax_rate,line_subtotal,line_tax,line_total)
  select company_id,result_id,line_no,id,catalog_item_id,item_snapshot,description,unit,quantity,unit_price,discount_value,tax_rate,line_subtotal,line_tax,line_total
  from public.sales_order_items where sales_order_id=source.id order by line_no;
  insert into public.finance_events(company_id,entity_type,entity_id,event_type,new_status,notes,created_by)
  values(source.company_id,'invoice',result_id,'created','draft','Created from '||source.sales_order_no,auth.uid());
  return result_id;
end $$;

create or replace function public.transition_invoice(invoice_id uuid, target_status public.invoice_status, event_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare target public.invoices%rowtype; prior text;
begin
  if not public.has_permission('finance.update') then raise exception 'not authorized'; end if;
  select * into target from public.invoices where id=invoice_id and company_id=public.current_company_id() for update;
  if not found then raise exception 'invoice not found'; end if;
  prior:=target.status::text;
  if target.status='draft' and target_status='issued' then
    if not public.has_permission('finance.approve') then raise exception 'approval permission required'; end if;
    update public.invoices set status='issued',issued_by=auth.uid(),issued_at=now() where id=invoice_id returning * into target;
  elsif target.status='draft' and target_status='cancelled' then
    update public.invoices set status='cancelled' where id=invoice_id returning * into target;
  elsif target.status in ('issued','partially_paid','paid','overdue') and target_status='void' then
    if not public.has_permission('finance.approve') then raise exception 'approval permission required'; end if;
    update public.invoices set status='void' where id=invoice_id returning * into target;
  else raise exception 'invalid invoice transition'; end if;
  insert into public.finance_events(company_id,entity_type,entity_id,event_type,old_status,new_status,notes,created_by)
  values(target.company_id,'invoice',target.id,case when target_status='issued' then 'issued' else 'status_changed' end,prior,target.status::text,event_note,auth.uid());
  if target.sales_order_id is not null then perform public.refresh_sales_order_finance(target.sales_order_id); end if;
  return to_jsonb(target);
end $$;

create or replace function public.post_finance_payment(payload jsonb, allocations jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare company uuid:=public.current_company_id(); result_id uuid; number text; amount numeric(14,2); allocated numeric(14,2); item jsonb;
declare customer uuid:=nullif(payload->>'customer_id','')::uuid; vendor uuid:=nullif(payload->>'vendor_id','')::uuid; kind text:=payload->>'payment_type'; currency char(3):=coalesce(payload->>'currency_code','QAR');
begin
  if not public.has_permission('finance.create') then raise exception 'not authorized'; end if;
  amount:=nullif(payload->>'amount','')::numeric;
  if amount is null or amount<=0 or kind not in ('customer_receipt','vendor_payment','refund','adjustment') then raise exception 'invalid payment'; end if;
  if (customer is not null)::integer+(vendor is not null)::integer<>1 then raise exception 'select exactly one customer or vendor'; end if;
  select coalesce(sum((value->>'allocated_amount')::numeric),0) into allocated from jsonb_array_elements(coalesce(allocations,'[]'));
  if allocated>amount then raise exception 'allocations exceed payment amount'; end if;
  if kind='customer_receipt' and (customer is null or vendor is not null) then raise exception 'customer receipt requires a customer'; end if;
  if kind='vendor_payment' and (vendor is null or customer is not null) then raise exception 'vendor payment requires a vendor'; end if;
  if kind in ('refund','adjustment') and allocated<>0 then raise exception 'refunds and adjustments cannot be allocated'; end if;
  for item in select value from jsonb_array_elements(coalesce(allocations,'[]')) loop
    if (item->>'allocated_amount')::numeric<=0 then raise exception 'allocation must be positive'; end if;
    if kind='customer_receipt' and (nullif(item->>'expense_id','') is not null or not exists(select 1 from public.invoices where id=(item->>'invoice_id')::uuid and company_id=company and customer_id=customer and currency_code=currency and status in ('issued','partially_paid','overdue') and balance_due >= (item->>'allocated_amount')::numeric)) then raise exception 'invalid or excessive invoice allocation'; end if;
    if kind='vendor_payment' and (nullif(item->>'invoice_id','') is not null or not exists(select 1 from public.expenses where id=(item->>'expense_id')::uuid and company_id=company and vendor_id=vendor and currency_code=currency and expense_status='posted' and payment_status in ('unpaid','partially_paid') and balance_due >= (item->>'allocated_amount')::numeric)) then raise exception 'invalid or excessive expense allocation'; end if;
  end loop;
  number:=public.next_finance_document_number('payment');
  insert into public.payments(company_id,payment_no,customer_id,vendor_id,payment_type,payment_date,amount,currency_code,payment_method,reference_no,notes,received_by,created_by,status)
  values(company,number,customer,vendor,kind,coalesce(nullif(payload->>'payment_date','')::date,current_date),amount,currency,
    payload->>'payment_method',nullif(payload->>'reference_no',''),nullif(payload->>'notes',''),auth.uid(),auth.uid(),'posted') returning id into result_id;
  for item in select value from jsonb_array_elements(coalesce(allocations,'[]')) loop
    insert into public.payment_allocations(company_id,payment_id,invoice_id,expense_id,allocated_amount)
    values(company,result_id,nullif(item->>'invoice_id','')::uuid,nullif(item->>'expense_id','')::uuid,(item->>'allocated_amount')::numeric);
    if nullif(item->>'invoice_id','') is not null then perform public.refresh_invoice_balance((item->>'invoice_id')::uuid); end if;
    if nullif(item->>'expense_id','') is not null then perform public.refresh_expense_balance((item->>'expense_id')::uuid); end if;
  end loop;
  insert into public.finance_events(company_id,entity_type,entity_id,event_type,new_status,notes,created_by)
  values(company,'payment',result_id,'posted','posted','Allocated '||allocated||' of '||amount,auth.uid());
  return result_id;
end $$;

create or replace function public.void_finance_payment(payment_id uuid, reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare target public.payments%rowtype; allocation record;
begin
  if not public.has_permission('finance.approve') then raise exception 'not authorized'; end if;
  update public.payments set status='void' where id=payment_id and company_id=public.current_company_id() and status='posted' returning * into target;
  if not found then raise exception 'posted payment not found'; end if;
  for allocation in select invoice_id,expense_id from public.payment_allocations where payment_allocations.payment_id=target.id loop
    if allocation.invoice_id is not null then perform public.refresh_invoice_balance(allocation.invoice_id); end if;
    if allocation.expense_id is not null then perform public.refresh_expense_balance(allocation.expense_id); end if;
  end loop;
  insert into public.finance_events(company_id,entity_type,entity_id,event_type,old_status,new_status,notes,created_by)
  values(target.company_id,'payment',target.id,'voided','posted','void',reason,auth.uid());
end $$;

create or replace function public.save_finance_vendor(vendor_id uuid, payload jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare result_id uuid; company uuid:=public.current_company_id(); code text;
begin
  if not public.has_permission(case when vendor_id is null then 'finance.create' else 'finance.update' end) then raise exception 'not authorized'; end if;
  code:=coalesce(nullif(payload->>'vendor_code',''),public.next_finance_document_number('vendor'));
  if vendor_id is null then
    insert into public.vendors(company_id,vendor_code,legal_name,display_name,contact_person,email,phone,alternate_phone,address,tax_registration_no,payment_terms,currency_code,status,notes)
    values(company,code,payload->>'legal_name',coalesce(nullif(payload->>'display_name',''),payload->>'legal_name'),nullif(payload->>'contact_person',''),nullif(payload->>'email',''),nullif(payload->>'phone',''),nullif(payload->>'alternate_phone',''),coalesce(payload->'address','{}'),nullif(payload->>'tax_registration_no',''),nullif(payload->>'payment_terms','')::integer,coalesce(payload->>'currency_code','QAR'),coalesce(nullif(payload->>'status',''),'active')::public.record_status,nullif(payload->>'notes','')) returning id into result_id;
  else
    update public.vendors set legal_name=payload->>'legal_name',display_name=coalesce(nullif(payload->>'display_name',''),payload->>'legal_name'),contact_person=nullif(payload->>'contact_person',''),email=nullif(payload->>'email',''),phone=nullif(payload->>'phone',''),alternate_phone=nullif(payload->>'alternate_phone',''),address=coalesce(payload->'address',address),tax_registration_no=nullif(payload->>'tax_registration_no',''),payment_terms=nullif(payload->>'payment_terms','')::integer,currency_code=coalesce(payload->>'currency_code',currency_code),status=coalesce(nullif(payload->>'status',''),status::text)::public.record_status,notes=nullif(payload->>'notes','') where id=vendor_id and company_id=company returning id into result_id;
  end if;
  if result_id is null then raise exception 'vendor not found'; end if; return result_id;
end $$;

create or replace function public.save_finance_expense(expense_id uuid, payload jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare result_id uuid; company uuid:=public.current_company_id(); number text;
begin
  if not public.has_permission(case when expense_id is null then 'finance.create' else 'finance.update' end) then raise exception 'not authorized'; end if;
  if expense_id is null then
    number:=public.next_finance_document_number('expense');
    insert into public.expenses(company_id,expense_no,vendor_id,expense_date,due_date,category,description,currency_code,subtotal,tax_total,reference_no,expense_status,payment_status,created_by,submitted_by,notes)
    values(company,number,nullif(payload->>'vendor_id','')::uuid,coalesce(nullif(payload->>'expense_date','')::date,current_date),nullif(payload->>'due_date','')::date,payload->>'category',payload->>'description',coalesce(payload->>'currency_code','QAR'),(payload->>'subtotal')::numeric,coalesce(nullif(payload->>'tax_total','')::numeric,0),nullif(payload->>'reference_no',''),'draft','unpaid',auth.uid(),auth.uid(),nullif(payload->>'notes','')) returning id into result_id;
  else
    update public.expenses set vendor_id=nullif(payload->>'vendor_id','')::uuid,expense_date=coalesce(nullif(payload->>'expense_date','')::date,expense_date),due_date=nullif(payload->>'due_date','')::date,category=payload->>'category',description=payload->>'description',currency_code=coalesce(payload->>'currency_code',currency_code),subtotal=(payload->>'subtotal')::numeric,tax_total=coalesce(nullif(payload->>'tax_total','')::numeric,0),reference_no=nullif(payload->>'reference_no',''),notes=nullif(payload->>'notes','') where id=expense_id and company_id=company and expense_status='draft' returning id into result_id;
  end if;
  if result_id is null then raise exception 'draft expense not found'; end if; return result_id;
end $$;

create or replace function public.transition_finance_expense(expense_id uuid, target_status text, event_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare target public.expenses%rowtype; prior text;
begin
  if not public.has_permission('finance.approve') then raise exception 'not authorized'; end if;
  select * into target from public.expenses where id=expense_id and company_id=public.current_company_id() for update;
  if not found then raise exception 'expense not found'; end if; prior:=target.expense_status;
  if target.expense_status='draft' and target_status='approved' then update public.expenses set expense_status='approved',approved_by=auth.uid(),approved_at=now() where id=expense_id returning * into target;
  elsif target.expense_status='approved' and target_status='posted' then update public.expenses set expense_status='posted' where id=expense_id returning * into target;
  elsif target.expense_status in ('draft','approved','posted') and target_status='void' then update public.expenses set expense_status='void',payment_status='void' where id=expense_id returning * into target;
  else raise exception 'invalid expense transition'; end if;
  insert into public.finance_events(company_id,entity_type,entity_id,event_type,old_status,new_status,notes,created_by)
  values(target.company_id,'expense',target.id,'status_changed',prior,target.expense_status,event_note,auth.uid());
  return to_jsonb(target);
end $$;

create or replace function public.finance_profit_loss(date_from date, date_to date)
returns table(revenue numeric, expenses numeric, net_profit numeric) language sql stable security invoker set search_path=public as $$
  with r as (select coalesce(sum(subtotal-discount_total),0)::numeric value from public.invoices where invoice_date between date_from and date_to and status in ('issued','partially_paid','paid','overdue')),
  e as (select coalesce(sum(subtotal),0)::numeric value from public.expenses where expense_date between date_from and date_to and expense_status='posted' and payment_status<>'void')
  select r.value,e.value,r.value-e.value from r,e
$$;

create or replace function public.finance_dashboard_summary(date_from date, date_to date)
returns jsonb language sql stable security invoker set search_path=public as $$
  select jsonb_build_object(
    'total_receivables',(select coalesce(sum(balance_due),0) from public.invoices where status in ('issued','partially_paid','overdue')),
    'overdue_invoices',(select count(*) from public.invoices where status='overdue' or (status in ('issued','partially_paid') and due_date<current_date and balance_due>0)),
    'pending_customer_payments',(select coalesce(sum(balance_due),0) from public.invoices where status in ('issued','partially_paid','overdue')),
    'invoice_value',(select coalesce(sum(grand_total),0) from public.invoices where invoice_date between date_from and date_to and status not in ('draft','void','cancelled')),
    'payments_received',(select coalesce(sum(amount),0) from public.payments where payment_date between date_from and date_to and payment_type='customer_receipt' and status='posted'),
    'unpaid_expenses',(select coalesce(sum(balance_due),0) from public.expenses where expense_status='posted' and payment_status in ('unpaid','partially_paid')),
    'expense_value',(select coalesce(sum(subtotal),0) from public.expenses where expense_date between date_from and date_to and expense_status='posted'),
    'queue_count',(select count(*) from public.sales_orders o where o.status in ('confirmed','partially_fulfilled','fulfilled') and o.finance_status='ready' and not exists(select 1 from public.invoices i where i.sales_order_id=o.id and i.status not in ('void','cancelled')))
  )
$$;

create or replace function public.finance_monthly_trend(date_from date, date_to date)
returns table(month date, income numeric, expense numeric) language sql stable security invoker set search_path=public as $$
  with months as (select generate_series(date_trunc('month',date_from)::date,date_trunc('month',date_to)::date,interval '1 month')::date month)
  select m.month,
    coalesce((select sum(i.subtotal-i.discount_total) from public.invoices i where date_trunc('month',i.invoice_date)::date=m.month and i.status in ('issued','partially_paid','paid','overdue')),0),
    coalesce((select sum(e.subtotal) from public.expenses e where date_trunc('month',e.expense_date)::date=m.month and e.expense_status='posted' and e.payment_status<>'void'),0)
  from months m order by m.month
$$;

-- ---------------------------------------------------------------------------
-- 3. Finance queues, ageing and reporting views.
-- ---------------------------------------------------------------------------

drop view if exists public.finance_sales_order_queue;
create view public.finance_sales_order_queue with (security_invoker=true) as
select o.id,o.company_id,o.sales_order_no,o.customer_id,o.customer_snapshot,o.order_date,o.currency_code,o.payment_terms,o.subtotal,o.discount_total,o.tax_total,o.grand_total,o.finance_status,o.finance_ready_at,o.assigned_sales_user_id
from public.sales_orders o where o.status in ('confirmed','partially_fulfilled','fulfilled') and o.finance_status='ready'
and not exists(select 1 from public.invoices i where i.sales_order_id=o.id and i.status not in ('void','cancelled'));

create view public.finance_pending_items with (security_invoker=true) as
select i.company_id,'receivable'::text item_type,i.id,i.invoice_no document_no,i.customer_id party_id,null::uuid vendor_id,
  coalesce(i.customer_snapshot->>'display_name',i.customer_snapshot->>'legal_name','Customer') party_name,i.invoice_date document_date,i.due_date,i.currency_code,i.balance_due,
  case when i.due_date<current_date then 'overdue' else i.status::text end status,case when i.due_date is null or i.due_date>=current_date then 'current' when current_date-i.due_date<=30 then '1-30' when current_date-i.due_date<=60 then '31-60' when current_date-i.due_date<=90 then '61-90' else '90+' end ageing_bucket,
  o.assigned_sales_user_id
from public.invoices i left join public.sales_orders o on o.id=i.sales_order_id
where i.status in ('issued','partially_paid','overdue') and i.balance_due>0
union all
select e.company_id,'payable',e.id,e.expense_no,null,e.vendor_id,coalesce(v.display_name,v.legal_name,'Unassigned vendor'),e.expense_date,e.due_date,e.currency_code,e.balance_due,e.payment_status,
  case when e.due_date is null or e.due_date>=current_date then 'current' when current_date-e.due_date<=30 then '1-30' when current_date-e.due_date<=60 then '31-60' when current_date-e.due_date<=90 then '61-90' else '90+' end,null
from public.expenses e left join public.vendors v on v.id=e.vendor_id
where e.expense_status='posted' and e.payment_status in ('unpaid','partially_paid') and e.balance_due>0;

create view public.finance_vendor_outstanding with (security_invoker=true) as
select e.company_id,e.vendor_id,e.currency_code,count(*)::bigint outstanding_expense_count,
  sum(e.balance_due)::numeric outstanding_balance
from public.expenses e
where e.vendor_id is not null and e.expense_status='posted'
  and e.payment_status in ('unpaid','partially_paid') and e.balance_due>0
group by e.company_id,e.vendor_id,e.currency_code;

grant select on public.finance_sales_order_queue,public.finance_pending_items,public.finance_vendor_outstanding to authenticated;

insert into public.roles(company_id,name,display_name,description,is_system) values
  (null,'finance_admin','Finance admin','Full finance administration and approvals',true),
  (null,'finance_staff','Finance staff','Finance drafts, payments, vendors, and expenses',true)
on conflict(company_id,name) do nothing;
insert into public.role_permissions(role_id,permission_id)
select r.id,p.id from public.roles r cross join public.permissions p
where r.company_id is null and (
  (r.name='finance_admin' and p.code in ('dashboard.view','finance.manage','sales.view','reports.view','reports.export')) or
  (r.name='finance_staff' and p.code in ('dashboard.view','finance.view','finance.create','finance.update','sales.view'))
) on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 4. RLS, private receipt storage, grants, audit and indexes.
-- ---------------------------------------------------------------------------

alter table public.payment_allocations enable row level security;
alter table public.expense_receipts enable row level security;
alter table public.finance_events enable row level security;
alter table public.finance_document_sequences enable row level security;

drop policy if exists vendor_select on public.vendors; drop policy if exists vendor_write on public.vendors;
drop policy if exists invoice_select on public.invoices; drop policy if exists invoice_write on public.invoices;
drop policy if exists invoice_item_select on public.invoice_items; drop policy if exists invoice_item_write on public.invoice_items;
drop policy if exists payment_select on public.payments; drop policy if exists payment_manage on public.payments;
drop policy if exists expense_select on public.expenses; drop policy if exists expense_manage on public.expenses;

create policy finance_vendor_select on public.vendors for select to authenticated using(company_id=public.current_company_id() and public.has_permission('finance.view'));
create policy finance_vendor_insert on public.vendors for insert to authenticated with check(company_id=public.current_company_id() and public.has_permission('finance.create'));
create policy finance_vendor_update on public.vendors for update to authenticated using(company_id=public.current_company_id() and public.has_permission('finance.update')) with check(company_id=public.current_company_id() and public.has_permission('finance.update'));

create policy finance_invoice_select on public.invoices for select to authenticated using(company_id=public.current_company_id() and (public.has_permission('finance.view') or (public.has_permission('sales.view') and exists(select 1 from public.sales_orders o where o.id=sales_order_id and o.assigned_sales_user_id=auth.uid()))));
create policy finance_invoice_item_select on public.invoice_items for select to authenticated using(company_id=public.current_company_id() and exists(select 1 from public.invoices i where i.id=invoice_id));
create policy finance_payment_select on public.payments for select to authenticated using(company_id=public.current_company_id() and public.has_permission('finance.view'));
create policy finance_allocation_select on public.payment_allocations for select to authenticated using(company_id=public.current_company_id() and public.has_permission('finance.view'));
create policy finance_expense_select on public.expenses for select to authenticated using(company_id=public.current_company_id() and public.has_permission('finance.view'));
create policy finance_receipt_select on public.expense_receipts for select to authenticated using(company_id=public.current_company_id() and public.has_permission('finance.view'));
create policy finance_receipt_insert on public.expense_receipts for insert to authenticated with check(company_id=public.current_company_id() and uploaded_by=auth.uid() and public.has_permission('finance.create'));
create policy finance_event_select on public.finance_events for select to authenticated using(company_id=public.current_company_id() and public.has_permission('finance.view'));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('finance-receipts','finance-receipts',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create policy finance_receipt_object_insert on storage.objects for insert to authenticated with check(bucket_id='finance-receipts' and (storage.foldername(name))[1]=public.current_company_id()::text and (storage.foldername(name))[2]=auth.uid()::text and public.has_permission('finance.create'));
create policy finance_receipt_object_select on storage.objects for select to authenticated using(bucket_id='finance-receipts' and (storage.foldername(name))[1]=public.current_company_id()::text and public.has_permission('finance.view'));
create policy finance_receipt_object_delete on storage.objects for delete to authenticated using(bucket_id='finance-receipts' and (storage.foldername(name))[1]=public.current_company_id()::text and ((storage.foldername(name))[2]=auth.uid()::text or public.has_permission('finance.manage')));

revoke all on public.vendors,public.invoices,public.invoice_items,public.payments,public.payment_allocations,public.expenses,public.expense_receipts,public.finance_events,public.finance_document_sequences from anon,authenticated;
grant select on public.vendors,public.invoices,public.invoice_items,public.payments,public.payment_allocations,public.expenses,public.expense_receipts,public.finance_events to authenticated;
grant insert,update on public.vendors to authenticated;
grant insert on public.expense_receipts to authenticated;
grant usage,select on all sequences in schema public to authenticated;

revoke all on function public.next_finance_document_number(text),public.refresh_sales_order_finance(uuid),public.refresh_invoice_balance(uuid),public.refresh_expense_balance(uuid),public.create_invoice_from_sales_order(uuid,date,date,text),public.transition_invoice(uuid,public.invoice_status,text),public.post_finance_payment(jsonb,jsonb),public.void_finance_payment(uuid,text),public.save_finance_vendor(uuid,jsonb),public.save_finance_expense(uuid,jsonb),public.transition_finance_expense(uuid,text,text) from public,anon;
grant execute on function public.create_invoice_from_sales_order(uuid,date,date,text),public.transition_invoice(uuid,public.invoice_status,text),public.post_finance_payment(jsonb,jsonb),public.void_finance_payment(uuid,text),public.save_finance_vendor(uuid,jsonb),public.save_finance_expense(uuid,jsonb),public.transition_finance_expense(uuid,text,text),public.finance_profit_loss(date,date),public.finance_dashboard_summary(date,date),public.finance_monthly_trend(date,date) to authenticated;

create trigger set_invoice_items_updated_at before update on public.invoice_items for each row execute function public.set_updated_at();
create trigger audit_payment_allocations after insert or update or delete on public.payment_allocations for each row execute function public.capture_audit_event();
create trigger audit_expense_receipts after insert or update or delete on public.expense_receipts for each row execute function public.capture_audit_event();
create trigger audit_finance_events after insert or update or delete on public.finance_events for each row execute function public.capture_audit_event();

create or replace function public.prevent_vendor_delete() returns trigger language plpgsql set search_path=public as $$
begin if exists(select 1 from public.expenses where vendor_id=old.id) then raise exception 'vendor has linked expenses; mark it inactive'; end if; return old; end $$;
create trigger prevent_vendor_hard_delete before delete on public.vendors for each row execute function public.prevent_vendor_delete();

create index if not exists finance_invoice_status_due_idx on public.invoices(company_id,status,due_date) where status in ('issued','partially_paid','overdue');
create index if not exists finance_invoice_customer_date_idx on public.invoices(company_id,customer_id,invoice_date desc);
create index if not exists finance_payment_party_date_idx on public.payments(company_id,customer_id,vendor_id,payment_date desc);
create index if not exists finance_allocation_invoice_idx on public.payment_allocations(invoice_id) where invoice_id is not null;
create index if not exists finance_allocation_expense_idx on public.payment_allocations(expense_id) where expense_id is not null;
create index if not exists finance_expense_pending_idx on public.expenses(company_id,payment_status,due_date) where expense_status='posted';
create index if not exists finance_expense_vendor_date_idx on public.expenses(company_id,vendor_id,expense_date desc);
create index if not exists finance_events_entity_idx on public.finance_events(company_id,entity_type,entity_id,created_at desc);
create index if not exists finance_receipts_expense_idx on public.expense_receipts(expense_id,created_at desc);

commit;
