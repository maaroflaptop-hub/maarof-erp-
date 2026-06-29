begin;

alter table public.quotations
  add column if not exists costing_status text not null default 'draft',
  add column if not exists costing_submitted_by uuid references auth.users(id) on delete set null,
  add column if not exists costing_submitted_at timestamptz,
  add column if not exists costing_reviewed_by uuid references auth.users(id) on delete set null,
  add column if not exists costing_reviewed_at timestamptz,
  add column if not exists costing_review_note text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'quotation_costing_status_valid') then
    alter table public.quotations add constraint quotation_costing_status_valid check (costing_status in ('draft','submitted','approved','rejected'));
  end if;
end $$;

create or replace function public.reset_quotation_costing()
returns trigger language plpgsql security definer set search_path = public as $$
declare target_id uuid;
begin
  target_id := coalesce(new.quotation_id, old.quotation_id);
  update public.quotations
  set costing_status='draft', costing_submitted_by=null, costing_submitted_at=null, costing_reviewed_by=null, costing_reviewed_at=null, costing_review_note=null
  where id=target_id and costing_status <> 'draft';
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;

drop trigger if exists reset_quotation_costing_on_line_change on public.quotation_items;
create trigger reset_quotation_costing_on_line_change
after insert or update or delete on public.quotation_items
for each row execute function public.reset_quotation_costing();

create or replace function public.transition_quotation_costing(quote_id uuid, costing_action text, review_note text default null)
returns public.quotations language plpgsql security definer set search_path = public as $$
declare quote public.quotations; can_submit boolean; can_review boolean;
begin
  select * into quote from public.quotations where id=quote_id and company_id=public.current_company_id() for update;
  if quote.id is null then raise exception 'quotation not found'; end if;
  can_submit := (public.has_permission('sales.create') or public.has_permission('sales.update') or public.has_permission('sales.manage')) and public.is_sales_owner(quote.assigned_sales_user_id);
  can_review := public.has_permission('sales.approve') or public.has_permission('finance.approve') or public.has_permission('sales.manage');

  if costing_action='submit' then
    if not can_submit or quote.costing_status not in ('draft','rejected') then raise exception 'costing cannot be submitted'; end if;
    update public.quotations set costing_status='submitted', costing_submitted_by=auth.uid(), costing_submitted_at=now(), costing_reviewed_by=null, costing_reviewed_at=null, costing_review_note=null where id=quote_id returning * into quote;
  elsif costing_action='approve' then
    if not can_review or quote.costing_status <> 'submitted' then raise exception 'costing cannot be approved'; end if;
    update public.quotations set costing_status='approved', costing_reviewed_by=auth.uid(), costing_reviewed_at=now(), costing_review_note=nullif(review_note,'') where id=quote_id returning * into quote;
  elsif costing_action='reject' then
    if not can_review or quote.costing_status <> 'submitted' then raise exception 'costing cannot be rejected'; end if;
    update public.quotations set costing_status='rejected', costing_reviewed_by=auth.uid(), costing_reviewed_at=now(), costing_review_note=nullif(review_note,'') where id=quote_id returning * into quote;
  else
    raise exception 'unsupported costing action';
  end if;
  return quote;
end $$;

create or replace function public.quotation_estimation(quote_id uuid)
returns table(line_no integer,description text,quantity numeric,unit_price numeric,estimated_unit_cost numeric,estimated_line_cost numeric,margin_amount numeric,margin_percent numeric,line_total numeric)
language sql stable security definer set search_path=public as $$
  select qi.line_no,qi.description,qi.quantity,qi.unit_price,qi.estimated_unit_cost,qi.estimated_line_cost,qi.margin_amount,qi.margin_percent,qi.line_total
  from public.quotation_items qi join public.quotations q on q.id=qi.quotation_id
  where qi.quotation_id=quote_id and q.company_id=public.current_company_id()
    and (public.has_permission('sales.manage') or public.has_permission('finance.view') or public.has_permission('sales.approve') or public.has_permission('finance.approve')) order by qi.line_no
$$;

revoke all on function public.transition_quotation_costing(uuid,text,text) from public,anon;
grant execute on function public.transition_quotation_costing(uuid,text,text) to authenticated;
grant execute on function public.reset_quotation_costing() to authenticated;

commit;
