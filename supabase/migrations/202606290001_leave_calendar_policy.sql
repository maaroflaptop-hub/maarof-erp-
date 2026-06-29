begin;

alter table public.leave_applications
  add column if not exists reason text,
  add column if not exists description text,
  add column if not exists leave_year integer,
  add column if not exists medical_certificate_url text,
  add column if not exists medical_certificate_name text,
  add column if not exists medical_certificate_size bigint check (medical_certificate_size is null or medical_certificate_size <= 10485760),
  add column if not exists compassionate_location text check (compassionate_location is null or compassionate_location in ('within_qatar','outside_qatar')),
  add column if not exists paid_days numeric(8,2) not null default 0,
  add column if not exists half_pay_days numeric(8,2) not null default 0,
  add column if not exists unpaid_days numeric(8,2) not null default 0,
  add column if not exists salary_deduction_amount numeric(14,2) not null default 0,
  add column if not exists salary_impact_month text,
  add column if not exists expires_at date,
  add column if not exists applicant_role text;

update public.leave_applications
set reason = coalesce(reason, purpose),
    leave_year = coalesce(leave_year, extract(year from start_date)::integer),
    salary_impact_month = coalesce(salary_impact_month, to_char(start_date, 'YYYY-MM')),
    expires_at = coalesce(expires_at, make_date(extract(year from start_date)::integer, 12, 31)),
    applicant_role = coalesce(applicant_role, 'employee'),
    paid_days = case when paid_days = 0 and half_pay_days = 0 and unpaid_days = 0 then working_days else paid_days end
where leave_year is null or reason is null or salary_impact_month is null or expires_at is null or applicant_role is null;

alter table public.leave_applications
  alter column leave_year set not null,
  alter column salary_impact_month set not null,
  alter column expires_at set not null,
  alter column applicant_role set not null;

create table if not exists public.company_holidays (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  holiday_date date not null,
  title text not null,
  is_paid boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(company_id, holiday_date, title)
);

create trigger company_holidays_updated_at
before update on public.company_holidays
for each row execute function public.set_updated_at();

alter table public.company_holidays enable row level security;

create policy company_holidays_select on public.company_holidays
for select to authenticated using (company_id = public.current_company_id() and public.has_permission('hr.view'));

create policy company_holidays_manage on public.company_holidays
for all to authenticated
using (company_id = public.current_company_id() and (public.has_permission('hr.manage') or public.has_permission('admin.manage')))
with check (company_id = public.current_company_id() and (public.has_permission('hr.manage') or public.has_permission('admin.manage')));

grant select, insert, update, delete on public.company_holidays to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('leave-certificates', 'leave-certificates', false, 10485760, array['image/png','image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy leave_certificate_read on storage.objects for select to authenticated
using (
  bucket_id = 'leave-certificates'
  and (
    public.has_permission('hr.manage')
    or public.has_permission('admin.manage')
    or (storage.foldername(name))[1] = public.current_employee_id()::text
  )
);

create policy leave_certificate_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'leave-certificates'
  and (storage.foldername(name))[1] = public.current_employee_id()::text
);

create or replace function public.reset_expired_pending_sick_leave(p_today date default current_date)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare affected integer;
begin
  update public.leave_applications
  set status = 'cancelled',
      updated_at = now()
  where leave_type = 'Sick Leave'
    and status in ('submitted','pending_approval')
    and expires_at <= p_today;

  get diagnostics affected = row_count;
  return affected;
end;
$$;

revoke all on function public.reset_expired_pending_sick_leave(date) from public;
grant execute on function public.reset_expired_pending_sick_leave(date) to authenticated;

create index if not exists leave_applications_employee_year_idx on public.leave_applications(employee_id, leave_year, leave_type, status);
create index if not exists leave_applications_salary_month_idx on public.leave_applications(salary_impact_month, status);
create index if not exists company_holidays_company_date_idx on public.company_holidays(company_id, holiday_date);

commit;
