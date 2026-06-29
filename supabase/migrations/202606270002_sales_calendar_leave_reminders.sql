begin;

-- Sales calendar, leave balances, and reminder outbox.

insert into public.permissions(code, module, action, description)
select module || '.' || action, module, action, initcap(module) || ' ' || action
from (values
  ('calendar','view'), ('calendar','create'), ('calendar','update'), ('calendar','delete'), ('calendar','assign'), ('calendar','manage'),
  ('reminders','view'), ('reminders','manage')
) seed(module, action)
on conflict (code) do nothing;

insert into public.role_permissions(role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on (
  (r.name = 'admin' and p.code in ('calendar.manage','calendar.assign','reminders.manage','hr.view','hr.create','hr.approve')) or
  (r.name = 'sales_hod' and p.code in ('calendar.view','calendar.create','calendar.update','calendar.assign','hr.view','hr.create','hr.approve','reminders.view')) or
  (r.name = 'sales_manager' and p.code in ('calendar.view','calendar.create','calendar.update','calendar.assign','hr.view','hr.create','hr.approve')) or
  (r.name = 'sales_representative' and p.code in ('calendar.view','calendar.create','calendar.update','hr.view','hr.create')) or
  (r.name = 'employee' and p.code in ('calendar.view','calendar.create','calendar.update')) or
  (r.name = 'manager' and p.code in ('calendar.view','calendar.create','calendar.update','calendar.assign'))
)
where r.company_id is null
on conflict do nothing;

create table if not exists public.company_reminder_settings (
  company_id uuid primary key references public.companies(id) on delete cascade,
  reminder_offsets_minutes integer[] not null default array[1440, 60, 15],
  meetings_enabled boolean not null default true,
  work_enabled boolean not null default true,
  leave_enabled boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.schedule_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  employee_id uuid not null,
  assigned_by_employee_id uuid,
  event_type text not null check (event_type in ('meeting','work','leave')),
  title text not null,
  description text,
  start_at timestamptz not null,
  end_at timestamptz not null,
  location text,
  meeting_url text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled','in_progress','completed')),
  lead_id uuid references public.leads(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  quotation_id uuid references public.quotations(id) on delete set null,
  sales_order_id uuid references public.sales_orders(id) on delete set null,
  related_leave_request_id uuid references public.leave_requests(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id),
  unique (related_leave_request_id),
  constraint schedule_event_employee_company_fk foreign key (employee_id, company_id)
    references public.employees(id, company_id) on delete cascade,
  constraint schedule_event_assigner_company_fk foreign key (assigned_by_employee_id, company_id)
    references public.employees(id, company_id) on delete set null (assigned_by_employee_id),
  constraint schedule_event_valid_time check (end_at >= start_at)
);

create table if not exists public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  schedule_event_id uuid references public.schedule_events(id) on delete cascade,
  leave_request_id uuid references public.leave_requests(id) on delete cascade,
  recipient_employee_id uuid,
  recipient_email text not null,
  subject text not null,
  body text not null,
  due_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending','sent','failed','cancelled')),
  attempts integer not null default 0,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (schedule_event_id, recipient_email, due_at),
  constraint outbox_employee_company_fk foreign key (recipient_employee_id, company_id)
    references public.employees(id, company_id) on delete cascade
);

insert into public.company_reminder_settings(company_id)
select id from public.companies
on conflict (company_id) do nothing;

create trigger set_company_reminder_settings_updated_at
before update on public.company_reminder_settings
for each row execute function public.set_updated_at();

create trigger set_schedule_events_updated_at
before update on public.schedule_events
for each row execute function public.set_updated_at();

create trigger set_notification_outbox_updated_at
before update on public.notification_outbox
for each row execute function public.set_updated_at();

alter table public.company_reminder_settings enable row level security;
alter table public.schedule_events enable row level security;
alter table public.notification_outbox enable row level security;

grant select, insert, update, delete on public.schedule_events to authenticated;
grant select, insert, update, delete on public.company_reminder_settings to authenticated;
grant select, update on public.notification_outbox to authenticated;

create or replace function public.can_manage_sales_calendar_employee(target_employee_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_super_admin()
    or public.has_permission('admin.manage')
    or public.has_permission('calendar.manage')
    or (
      public.has_permission('calendar.assign')
      and target_employee_id in (select employee_id from public.sales_performance_scope_employee_ids())
    )
$$;

create or replace function public.queue_schedule_event_reminders(event_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ev public.schedule_events;
  emp public.employees;
  settings public.company_reminder_settings;
  offset_minutes integer;
  enabled boolean;
begin
  select * into ev from public.schedule_events where id = event_id;
  if ev.id is null or ev.status in ('cancelled','rejected','completed') then
    update public.notification_outbox set status = 'cancelled'
    where schedule_event_id = event_id and status = 'pending';
    return;
  end if;

  select * into emp from public.employees where id = ev.employee_id and company_id = ev.company_id;
  if emp.id is null or nullif(emp.work_email, '') is null then return; end if;

  select * into settings from public.company_reminder_settings where company_id = ev.company_id;
  enabled := coalesce(
    case ev.event_type
      when 'meeting' then settings.meetings_enabled
      when 'work' then settings.work_enabled
      when 'leave' then settings.leave_enabled
      else false
    end,
    true
  );
  if not enabled then return; end if;

  delete from public.notification_outbox
  where schedule_event_id = ev.id and status = 'pending';

  foreach offset_minutes in array coalesce(settings.reminder_offsets_minutes, array[1440, 60, 15]) loop
    insert into public.notification_outbox(
      company_id, schedule_event_id, leave_request_id, recipient_employee_id, recipient_email,
      subject, body, due_at
    )
    select
      ev.company_id, ev.id, ev.related_leave_request_id, emp.id, emp.work_email,
      'Reminder: ' || ev.title,
      'You have ' || ev.event_type || ' scheduled for ' || to_char(ev.start_at, 'YYYY-MM-DD HH24:MI') || '.',
      ev.start_at - make_interval(mins => offset_minutes)
    where ev.start_at - make_interval(mins => offset_minutes) > now()
    on conflict (schedule_event_id, recipient_email, due_at) do nothing;
  end loop;
end
$$;

create or replace function public.queue_schedule_event_reminders_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.queue_schedule_event_reminders(new.id);
  return new;
end
$$;

create trigger queue_schedule_event_reminders_after_write
after insert or update of start_at, end_at, status, title, employee_id, event_type on public.schedule_events
for each row execute function public.queue_schedule_event_reminders_trigger();

create or replace function public.sync_leave_schedule_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  leave_name text;
begin
  select name into leave_name from public.leave_types where id = new.leave_type_id;

  insert into public.schedule_events(
    company_id, employee_id, event_type, title, description, start_at, end_at,
    status, related_leave_request_id, created_by
  )
  values (
    new.company_id,
    new.employee_id,
    'leave',
    coalesce(leave_name, 'Leave request'),
    new.reason,
    new.start_date::timestamptz + interval '9 hours',
    new.end_date::timestamptz + interval '18 hours',
    new.status::text,
    new.id,
    coalesce(new.approved_by, auth.uid())
  )
  on conflict (related_leave_request_id) do update set
    title = excluded.title,
    description = excluded.description,
    start_at = excluded.start_at,
    end_at = excluded.end_at,
    status = excluded.status,
    updated_at = now();

  return new;
end
$$;

drop trigger if exists sync_leave_schedule_event_after_write on public.leave_requests;
create trigger sync_leave_schedule_event_after_write
after insert or update of start_date, end_date, status, reason, leave_type_id on public.leave_requests
for each row execute function public.sync_leave_schedule_event();

create or replace function public.sales_leave_balances(
  date_from date default date_trunc('year', current_date)::date,
  date_to date default (date_trunc('year', current_date)::date + interval '1 year - 1 day')::date
)
returns table(
  employee_id uuid,
  employee_name text,
  leave_type_id uuid,
  leave_type_name text,
  entitlement numeric,
  used_days numeric,
  pending_days numeric,
  remaining_days numeric
)
language sql
stable
security definer
set search_path = public
as $$
  with scoped_employees as (
    select e.id, e.full_name
    from public.employees e
    where e.company_id = public.current_company_id()
      and e.id in (select employee_id from public.sales_performance_scope_employee_ids())
  ),
  active_types as (
    select id, name, annual_entitlement
    from public.leave_types
    where company_id = public.current_company_id() and is_active = true
  )
  select
    e.id,
    e.full_name,
    lt.id,
    lt.name,
    lt.annual_entitlement,
    coalesce(sum(lr.total_days) filter (where lr.status = 'approved'), 0),
    coalesce(sum(lr.total_days) filter (where lr.status = 'pending'), 0),
    greatest(lt.annual_entitlement - coalesce(sum(lr.total_days) filter (where lr.status = 'approved'), 0), 0)
  from scoped_employees e
  cross join active_types lt
  left join public.leave_requests lr on lr.employee_id = e.id
    and lr.leave_type_id = lt.id
    and lr.company_id = public.current_company_id()
    and lr.start_date <= date_to
    and lr.end_date >= date_from
    and lr.status in ('approved','pending')
  group by e.id, e.full_name, lt.id, lt.name, lt.annual_entitlement
  order by e.full_name, lt.name
$$;

create or replace function public.sales_calendar_dashboard(
  date_from date default current_date - 14,
  date_to date default current_date + 45
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with scope_ids as (
    select employee_id from public.sales_performance_scope_employee_ids()
  ),
  people as (
    select e.id, e.full_name, e.job_title, e.manager_employee_id, d.name as department_name
    from public.employees e
    left join public.departments d on d.id = e.department_id
    where e.company_id = public.current_company_id()
      and e.id in (select employee_id from scope_ids)
    order by e.full_name
  ),
  events as (
    select se.*, e.full_name as employee_name
    from public.schedule_events se
    join public.employees e on e.id = se.employee_id
    where se.company_id = public.current_company_id()
      and se.employee_id in (select employee_id from scope_ids)
      and se.start_at::date <= date_to
      and se.end_at::date >= date_from
    order by se.start_at
  ),
  leave_requests as (
    select lr.*, e.full_name as employee_name, lt.name as leave_type_name
    from public.leave_requests lr
    join public.employees e on e.id = lr.employee_id
    join public.leave_types lt on lt.id = lr.leave_type_id
    where lr.company_id = public.current_company_id()
      and lr.employee_id in (select employee_id from scope_ids)
      and lr.start_date <= date_to
      and lr.end_date >= date_from
    order by lr.created_at desc
  ),
  balances as (
    select * from public.sales_leave_balances(date_trunc('year', date_from)::date, date_to)
  ),
  settings as (
    select coalesce(to_jsonb(s), jsonb_build_object(
      'company_id', public.current_company_id(),
      'reminder_offsets_minutes', array[1440,60,15],
      'meetings_enabled', true,
      'work_enabled', true,
      'leave_enabled', true
    )) as value
    from (select 1) seed
    left join public.company_reminder_settings s on s.company_id = public.current_company_id()
  ),
  outbox as (
    select n.*
    from public.notification_outbox n
    left join public.schedule_events se on se.id = n.schedule_event_id
    where n.company_id = public.current_company_id()
      and (public.has_permission('reminders.manage') or public.current_user_has_role('sales_hod'))
      and (se.id is null or se.employee_id in (select employee_id from scope_ids))
    order by n.due_at desc
    limit 40
  )
  select jsonb_build_object(
    'scope', public.sales_performance_scope_label(),
    'currentEmployeeId', public.current_employee_id(),
    'people', coalesce((select jsonb_agg(to_jsonb(people)) from people), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(to_jsonb(events)) from events), '[]'::jsonb),
    'leaveRequests', coalesce((select jsonb_agg(to_jsonb(leave_requests)) from leave_requests), '[]'::jsonb),
    'leaveBalances', coalesce((select jsonb_agg(to_jsonb(balances)) from balances), '[]'::jsonb),
    'leaveTypes', coalesce((select jsonb_agg(to_jsonb(lt)) from public.leave_types lt where lt.company_id = public.current_company_id() and lt.is_active = true), '[]'::jsonb),
    'reminderSettings', (select value from settings),
    'outbox', coalesce((select jsonb_agg(to_jsonb(outbox)) from outbox), '[]'::jsonb)
  )
$$;

drop policy if exists schedule_event_select on public.schedule_events;
create policy schedule_event_select on public.schedule_events for select to authenticated
using (company_id = public.current_company_id() and employee_id in (select employee_id from public.sales_performance_scope_employee_ids()));

drop policy if exists schedule_event_insert on public.schedule_events;
create policy schedule_event_insert on public.schedule_events for insert to authenticated
with check (
  company_id = public.current_company_id()
  and public.has_permission('calendar.create')
  and (
    employee_id = public.current_employee_id()
    or public.can_manage_sales_calendar_employee(employee_id)
  )
);

drop policy if exists schedule_event_update on public.schedule_events;
create policy schedule_event_update on public.schedule_events for update to authenticated
using (
  company_id = public.current_company_id()
  and related_leave_request_id is null
  and (
    employee_id = public.current_employee_id()
    or assigned_by_employee_id = public.current_employee_id()
    or public.can_manage_sales_calendar_employee(employee_id)
  )
)
with check (
  company_id = public.current_company_id()
  and related_leave_request_id is null
  and (
    employee_id = public.current_employee_id()
    or assigned_by_employee_id = public.current_employee_id()
    or public.can_manage_sales_calendar_employee(employee_id)
  )
);

drop policy if exists reminder_settings_select on public.company_reminder_settings;
create policy reminder_settings_select on public.company_reminder_settings for select to authenticated
using (company_id = public.current_company_id());

drop policy if exists reminder_settings_manage on public.company_reminder_settings;
create policy reminder_settings_manage on public.company_reminder_settings for all to authenticated
using (company_id = public.current_company_id() and (public.has_permission('reminders.manage') or public.has_permission('hr.manage') or public.has_permission('admin.manage')))
with check (company_id = public.current_company_id() and (public.has_permission('reminders.manage') or public.has_permission('hr.manage') or public.has_permission('admin.manage')));

drop policy if exists outbox_select on public.notification_outbox;
create policy outbox_select on public.notification_outbox for select to authenticated
using (
  company_id = public.current_company_id()
  and (
    public.has_permission('reminders.manage')
    or public.has_permission('hr.manage')
    or public.current_user_has_role('sales_hod')
    or recipient_employee_id = public.current_employee_id()
  )
);

drop policy if exists outbox_update on public.notification_outbox;
create policy outbox_update on public.notification_outbox for update to authenticated
using (company_id = public.current_company_id() and (public.has_permission('reminders.manage') or public.has_permission('hr.manage') or public.has_permission('admin.manage')))
with check (company_id = public.current_company_id() and (public.has_permission('reminders.manage') or public.has_permission('hr.manage') or public.has_permission('admin.manage')));

create index if not exists schedule_events_company_employee_start_idx on public.schedule_events(company_id, employee_id, start_at);
create index if not exists schedule_events_leave_idx on public.schedule_events(related_leave_request_id) where related_leave_request_id is not null;
create index if not exists notification_outbox_due_idx on public.notification_outbox(company_id, status, due_at);

revoke all on function public.can_manage_sales_calendar_employee(uuid) from public, anon;
revoke all on function public.queue_schedule_event_reminders(uuid) from public, anon;
revoke all on function public.sales_leave_balances(date, date) from public, anon;
revoke all on function public.sales_calendar_dashboard(date, date) from public, anon;
grant execute on function public.can_manage_sales_calendar_employee(uuid) to authenticated;
grant execute on function public.sales_leave_balances(date, date) to authenticated;
grant execute on function public.sales_calendar_dashboard(date, date) to authenticated;

commit;
