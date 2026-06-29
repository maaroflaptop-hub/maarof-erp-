begin;

-- Sales performance pilot: hierarchy-aware targets, scoped reporting, and RBAC.

insert into public.permissions(code, module, action, description)
select 'performance.' || action, 'performance', action, initcap(action) || ' performance'
from unnest(array['view','create','update','delete','approve','export','manage']) action
on conflict (code) do nothing;

insert into public.roles(company_id, name, display_name, description, is_system)
values
  (null, 'admin', 'Administrator', 'Workspace administration and access control', true),
  (null, 'sales_hod', 'Sales head of department', 'Department-wide Sales performance and manager oversight', true)
on conflict (company_id, name) do nothing;

insert into public.role_permissions(role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on (
  (r.name = 'admin' and p.code in ('dashboard.view','hr.manage','finance.manage','sales.manage','shipping.manage','reports.manage','settings.manage','admin.manage','performance.manage','performance.export')) or
  (r.name = 'sales_hod' and p.code in ('dashboard.view','sales.manage','reports.view','reports.export','performance.view','performance.manage','performance.export')) or
  (r.name = 'sales_manager' and p.code in ('performance.view','performance.manage','performance.export')) or
  (r.name = 'sales_representative' and p.code in ('performance.view','performance.export'))
)
where r.company_id is null
on conflict do nothing;

create table public.sales_performance_targets (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  employee_id uuid not null,
  period_start date not null,
  period_end date not null,
  metric text not null check (metric in ('confirmed_order_value','quotation_value','accepted_quote_value','new_leads','new_customers','margin_amount')),
  target_value numeric(14,2) not null check (target_value >= 0),
  currency_code char(3) not null default 'QAR' check (currency_code ~ '^[A-Z]{3}$'),
  status public.record_status not null default 'active',
  assigned_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, employee_id, period_start, period_end, metric),
  unique (id, company_id),
  constraint sales_target_employee_company_fk foreign key (employee_id, company_id)
    references public.employees(id, company_id) on delete cascade,
  constraint sales_target_valid_period check (period_end >= period_start)
);

create trigger set_sales_performance_targets_updated_at
before update on public.sales_performance_targets
for each row execute function public.set_updated_at();

create trigger audit_sales_performance_targets
after insert or update or delete on public.sales_performance_targets
for each row execute function public.capture_audit_event();

alter table public.sales_performance_targets enable row level security;
grant select, insert, update, delete on public.sales_performance_targets to authenticated;

create or replace function public.current_user_has_role(role_name text)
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
    where ur.company_id = public.current_company_id()
      and ur.user_id = auth.uid()
      and r.name = role_name
  )
$$;

create or replace function public.sales_performance_scope_employee_ids()
returns table(employee_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  with recursive
  me as (
    select public.current_employee_id() as id
  ),
  sales_departments as (
    select d.id, d.manager_employee_id
    from public.departments d
    where d.company_id = public.current_company_id()
      and d.is_active = true
      and (lower(d.code) = 'sales' or lower(d.name) like '%sales%')
  ),
  sales_people as (
    select e.id, e.manager_employee_id, e.department_id, e.user_id
    from public.employees e
    where e.company_id = public.current_company_id()
      and e.archived_at is null
      and e.status = 'active'
      and (
        e.department_id in (select id from sales_departments)
        or e.user_id in (
          select assigned_sales_user_id from public.leads where company_id = public.current_company_id() and assigned_sales_user_id is not null
          union
          select assigned_sales_user_id from public.customers where company_id = public.current_company_id() and assigned_sales_user_id is not null
          union
          select assigned_sales_user_id from public.quotations where company_id = public.current_company_id() and assigned_sales_user_id is not null
          union
          select assigned_sales_user_id from public.sales_orders where company_id = public.current_company_id() and assigned_sales_user_id is not null
        )
        or e.id = (select id from me)
      )
  ),
  reports(id) as (
    select sp.id
    from sales_people sp
    where sp.id = (select id from me)
    union
    select sp.id
    from sales_people sp
    join reports r on sp.manager_employee_id = r.id
  )
  select sp.id
  from sales_people sp
  where
    public.is_super_admin()
    or public.has_permission('admin.manage')
    or public.current_user_has_role('sales_hod')
    or exists (
      select 1 from sales_departments d
      where d.manager_employee_id = (select id from me)
    )
    or sp.id in (select id from reports)
$$;

create or replace function public.sales_performance_scope_label()
returns text
language sql
stable
security definer
set search_path = public
as $$
  with me as (select public.current_employee_id() as id)
  select case
    when public.is_super_admin() or public.has_permission('admin.manage') then 'admin'
    when public.current_user_has_role('sales_hod') or exists (
      select 1 from public.departments d
      where d.company_id = public.current_company_id()
        and d.manager_employee_id = (select id from me)
        and (lower(d.code) = 'sales' or lower(d.name) like '%sales%')
    ) then 'department'
    when exists (
      select 1 from public.employees e
      where e.company_id = public.current_company_id()
        and e.manager_employee_id = (select id from me)
        and e.archived_at is null
    ) then 'manager'
    else 'self'
  end
$$;

create or replace function public.sales_performance_dashboard(
  date_from date default date_trunc('month', current_date)::date,
  date_to date default current_date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  company uuid := public.current_company_id();
  can_margin boolean;
begin
  if company is null or not (
    public.has_permission('performance.view')
    or public.has_permission('sales.view')
    or public.has_permission('reports.view')
  ) then
    raise exception 'not authorized';
  end if;

  can_margin := public.has_permission('performance.manage')
    or public.has_permission('finance.view')
    or public.has_permission('admin.manage')
    or public.is_super_admin();

  return (
    with
    visible as (
      select e.id as employee_id, e.user_id, e.full_name, e.job_title, e.manager_employee_id,
             coalesce(d.name, 'Unassigned') as department_name
      from public.employees e
      left join public.departments d on d.id = e.department_id
      where e.company_id = company
        and e.id in (select employee_id from public.sales_performance_scope_employee_ids())
    ),
    owner_ids as (
      select user_id from visible where user_id is not null
    ),
    team as (
      select
        v.employee_id,
        v.user_id,
        v.full_name,
        v.job_title,
        v.manager_employee_id,
        v.department_name,
        coalesce(l.lead_count, 0) as lead_count,
        coalesce(l.qualified_value, 0) as qualified_value,
        coalesce(q.quote_count, 0) as quote_count,
        coalesce(q.quote_value, 0) as quote_value,
        coalesce(q.accepted_quote_value, 0) as accepted_quote_value,
        coalesce(o.confirmed_order_value, 0) as confirmed_order_value,
        coalesce(o.fulfilled_order_value, 0) as fulfilled_order_value,
        case when can_margin then coalesce(m.margin_amount, 0) else null end as margin_amount,
        coalesce(t.target_value, 0) as target_value
      from visible v
      left join lateral (
        select count(*)::int as lead_count,
               coalesce(sum(estimated_value) filter (where stage in ('qualified','proposal')), 0) as qualified_value
        from public.leads
        where company_id = company
          and assigned_sales_user_id = v.user_id
          and created_at::date between date_from and date_to
      ) l on true
      left join lateral (
        select count(*)::int as quote_count,
               coalesce(sum(grand_total), 0) as quote_value,
               coalesce(sum(grand_total) filter (where status in ('accepted','converted')), 0) as accepted_quote_value
        from public.quotations
        where company_id = company
          and assigned_sales_user_id = v.user_id
          and quotation_date between date_from and date_to
      ) q on true
      left join lateral (
        select coalesce(sum(grand_total) filter (where status in ('confirmed','partially_fulfilled','fulfilled')), 0) as confirmed_order_value,
               coalesce(sum(grand_total) filter (where status = 'fulfilled'), 0) as fulfilled_order_value
        from public.sales_orders
        where company_id = company
          and assigned_sales_user_id = v.user_id
          and order_date between date_from and date_to
      ) o on true
      left join lateral (
        select coalesce(sum(qi.margin_amount), 0) as margin_amount
        from public.quotation_items qi
        join public.quotations q on q.id = qi.quotation_id
        where q.company_id = company
          and q.assigned_sales_user_id = v.user_id
          and q.quotation_date between date_from and date_to
      ) m on true
      left join lateral (
        select coalesce(sum(target_value), 0) as target_value
        from public.sales_performance_targets
        where company_id = company
          and employee_id = v.employee_id
          and metric = 'confirmed_order_value'
          and status = 'active'
          and period_start <= date_to
          and period_end >= date_from
      ) t on true
    )
    select jsonb_build_object(
      'scope', public.sales_performance_scope_label(),
      'canViewMargin', can_margin,
      'period', jsonb_build_object('from', date_from, 'to', date_to),
      'summary', jsonb_build_object(
        'employees', (select count(*) from visible),
        'leads', (select coalesce(sum(lead_count), 0) from team),
        'pipelineValue', (select coalesce(sum(qualified_value), 0) from team),
        'quoteCount', (select coalesce(sum(quote_count), 0) from team),
        'quoteValue', (select coalesce(sum(quote_value), 0) from team),
        'acceptedQuoteValue', (select coalesce(sum(accepted_quote_value), 0) from team),
        'orderValue', (select coalesce(sum(confirmed_order_value), 0) from team),
        'fulfilledValue', (select coalesce(sum(fulfilled_order_value), 0) from team),
        'marginAmount', case when can_margin then (select coalesce(sum(margin_amount), 0) from team) else null end,
        'targetValue', (select coalesce(sum(target_value), 0) from team)
      ),
      'pipeline', coalesce((
        select jsonb_agg(row_to_json(row_data) order by sort_order)
        from (
          select stage, count(*)::int as count, coalesce(sum(estimated_value), 0) as value,
            case stage when 'new' then 1 when 'contacted' then 2 when 'qualified' then 3 when 'proposal' then 4 when 'won' then 5 else 6 end as sort_order
          from public.leads
          where company_id = company
            and assigned_sales_user_id in (select user_id from owner_ids)
            and created_at::date between date_from and date_to
          group by stage
        ) row_data
      ), '[]'::jsonb),
      'team', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'employeeId', employee_id,
            'userId', user_id,
            'fullName', full_name,
            'jobTitle', job_title,
            'managerEmployeeId', manager_employee_id,
            'departmentName', department_name,
            'leadCount', lead_count,
            'qualifiedValue', qualified_value,
            'quoteCount', quote_count,
            'quoteValue', quote_value,
            'acceptedQuoteValue', accepted_quote_value,
            'orderValue', confirmed_order_value,
            'fulfilledValue', fulfilled_order_value,
            'marginAmount', margin_amount,
            'targetValue', target_value,
            'achievementPercent', case when target_value > 0 then round(confirmed_order_value / target_value * 100, 1) else null end
          )
          order by confirmed_order_value desc, quote_value desc, full_name
        )
        from team
      ), '[]'::jsonb),
      'targets', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', t.id,
          'employeeId', t.employee_id,
          'employeeName', v.full_name,
          'metric', t.metric,
          'targetValue', t.target_value,
          'currencyCode', t.currency_code,
          'periodStart', t.period_start,
          'periodEnd', t.period_end,
          'status', t.status
        ) order by t.period_start desc, v.full_name)
        from public.sales_performance_targets t
        join visible v on v.employee_id = t.employee_id
        where t.company_id = company
          and t.period_start <= date_to
          and t.period_end >= date_from
      ), '[]'::jsonb),
      'recentQuotes', coalesce((
        select jsonb_agg(row_to_json(row_data))
        from (
          select id, quotation_no, quotation_date, status, grand_total, currency_code, customer_snapshot
          from public.quotations
          where company_id = company
            and assigned_sales_user_id in (select user_id from owner_ids)
          order by created_at desc
          limit 8
        ) row_data
      ), '[]'::jsonb),
      'recentOrders', coalesce((
        select jsonb_agg(row_to_json(row_data))
        from (
          select id, sales_order_no, order_date, status, finance_status, shipping_status, grand_total, currency_code, customer_snapshot
          from public.sales_orders
          where company_id = company
            and assigned_sales_user_id in (select user_id from owner_ids)
          order by created_at desc
          limit 8
        ) row_data
      ), '[]'::jsonb),
      'monthlyTrend', coalesce((
        select jsonb_agg(jsonb_build_object(
          'month', to_char(month_start, 'YYYY-MM'),
          'quoteValue', quote_value,
          'orderValue', order_value
        ) order by month_start)
        from (
          select month_start::date,
            coalesce((select sum(grand_total) from public.quotations q where q.company_id = company and q.assigned_sales_user_id in (select user_id from owner_ids) and date_trunc('month', q.quotation_date)::date = month_start), 0) as quote_value,
            coalesce((select sum(grand_total) from public.sales_orders o where o.company_id = company and o.assigned_sales_user_id in (select user_id from owner_ids) and date_trunc('month', o.order_date)::date = month_start and o.status in ('confirmed','partially_fulfilled','fulfilled')), 0) as order_value
          from generate_series(date_trunc('month', date_from)::date, date_trunc('month', date_to)::date, interval '1 month') month_start
        ) trend
      ), '[]'::jsonb),
      'pendingActions', jsonb_build_object(
        'draftQuotes', (select count(*) from public.quotations where company_id = company and assigned_sales_user_id in (select user_id from owner_ids) and status = 'draft'),
        'sentQuotes', (select count(*) from public.quotations where company_id = company and assigned_sales_user_id in (select user_id from owner_ids) and status = 'sent'),
        'financeReady', (select count(*) from public.sales_orders where company_id = company and assigned_sales_user_id in (select user_id from owner_ids) and finance_status = 'ready'),
        'shippingReady', (select count(*) from public.sales_orders where company_id = company and assigned_sales_user_id in (select user_id from owner_ids) and shipping_status in ('ready','processing'))
      )
    )
  );
end
$$;

revoke all on function public.current_user_has_role(text) from public, anon;
revoke all on function public.sales_performance_scope_employee_ids() from public, anon;
revoke all on function public.sales_performance_scope_label() from public, anon;
revoke all on function public.sales_performance_dashboard(date, date) from public, anon;
grant execute on function public.current_user_has_role(text) to authenticated;
grant execute on function public.sales_performance_scope_employee_ids() to authenticated;
grant execute on function public.sales_performance_scope_label() to authenticated;
grant execute on function public.sales_performance_dashboard(date, date) to authenticated;

create policy sales_target_scoped_select on public.sales_performance_targets
for select to authenticated
using (
  company_id = public.current_company_id()
  and employee_id in (select employee_id from public.sales_performance_scope_employee_ids())
);

create policy sales_target_manager_insert on public.sales_performance_targets
for insert to authenticated
with check (
  company_id = public.current_company_id()
  and public.has_permission('performance.manage')
  and employee_id in (select employee_id from public.sales_performance_scope_employee_ids())
);

create policy sales_target_manager_update on public.sales_performance_targets
for update to authenticated
using (
  company_id = public.current_company_id()
  and public.has_permission('performance.manage')
  and employee_id in (select employee_id from public.sales_performance_scope_employee_ids())
)
with check (
  company_id = public.current_company_id()
  and public.has_permission('performance.manage')
  and employee_id in (select employee_id from public.sales_performance_scope_employee_ids())
);

create policy sales_target_manager_delete on public.sales_performance_targets
for delete to authenticated
using (
  company_id = public.current_company_id()
  and public.has_permission('performance.manage')
  and employee_id in (select employee_id from public.sales_performance_scope_employee_ids())
);

create index sales_performance_targets_employee_period_idx
on public.sales_performance_targets(company_id, employee_id, period_start desc, period_end desc);

create index sales_performance_targets_metric_idx
on public.sales_performance_targets(company_id, metric, status);

commit;
