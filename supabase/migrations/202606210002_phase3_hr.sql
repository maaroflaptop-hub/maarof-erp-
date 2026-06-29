begin;

alter type public.record_status add value if not exists 'inactive';

-- Phase 3: normalized HR domain, hierarchy-aware RLS, private documents,
-- guarded leave approvals, and audited Excel import history.

-- ---------------------------------------------------------------------------
-- 1. Normalize the Phase 2 employee and leave contracts.
-- ---------------------------------------------------------------------------

alter table public.employees rename column employee_number to employee_code;
alter table public.employees rename column profile_id to user_id;
alter table public.employees rename column manager_id to manager_employee_id;
alter table public.employees rename column hire_date to joining_date;

alter table public.employees
  add column first_name text,
  add column last_name text,
  add column designation_id uuid,
  add column employee_category text,
  add column work_shift text,
  add column grade_band text,
  add column business_unit text,
  add column cost_centre text,
  add column working_company_name text,
  add column sponsor_name text,
  add column wps_sponsor text,
  add column archived_at timestamptz,
  add column archived_by uuid references auth.users(id) on delete set null;

update public.employees
set first_name = split_part(full_name, ' ', 1),
    last_name = nullif(trim(substr(full_name, length(split_part(full_name, ' ', 1)) + 1)), '')
where first_name is null;

update public.employees
set metadata = metadata || jsonb_build_object('legacy_department', department)
where department is not null;

alter table public.employees alter column first_name set not null;

create table public.designations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  department_id uuid,
  code text not null,
  name text not null,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, code),
  unique (id, company_id),
  constraint designation_department_company_fk foreign key (department_id, company_id)
    references public.departments(id, company_id) on delete set null (department_id)
);

alter table public.employees
  add constraint employee_designation_company_fk foreign key (designation_id, company_id)
    references public.designations(id, company_id) on delete set null (designation_id);

create table public.employee_sensitive_details (
  employee_id uuid primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  date_of_birth date,
  gender text,
  marital_status text,
  family_status boolean,
  number_of_dependents integer check (number_of_dependents is null or number_of_dependents >= 0),
  nationality text,
  blood_group text,
  personal_mobile text,
  local_address jsonb not null default '{}',
  international_address jsonb not null default '{}',
  emergency_contact jsonb not null default '{}',
  residence_id_number text,
  residence_id_profession text,
  residence_id_expiry date,
  visa_type text,
  hire_type text,
  work_permit jsonb not null default '{}',
  office_file_number text,
  access_card_number text,
  bank_details jsonb not null default '{}',
  passport_details jsonb not null default '{}',
  driving_license jsonb not null default '{}',
  insurance_card jsonb not null default '{}',
  education jsonb not null default '{}',
  travel_benefits jsonb not null default '{}',
  employment_benefits jsonb not null default '{}',
  basic_salary numeric(14,2) check (basic_salary is null or basic_salary >= 0),
  hra numeric(14,2) check (hra is null or hra >= 0),
  food_allowance numeric(14,2) check (food_allowance is null or food_allowance >= 0),
  mobile_allowance numeric(14,2) check (mobile_allowance is null or mobile_allowance >= 0),
  special_allowance numeric(14,2) check (special_allowance is null or special_allowance >= 0),
  overtime_allowance numeric(14,2) check (overtime_allowance is null or overtime_allowance >= 0),
  total_salary numeric(14,2) check (total_salary is null or total_salary >= 0),
  raw_import_data jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (employee_id, company_id),
  constraint sensitive_employee_company_fk foreign key (employee_id, company_id)
    references public.employees(id, company_id) on delete cascade
);

insert into public.employee_sensitive_details (employee_id, company_id, date_of_birth, personal_mobile, basic_salary)
select id, company_id, date_of_birth, phone, base_salary from public.employees
where date_of_birth is not null or phone is not null or base_salary is not null
on conflict (employee_id) do nothing;

alter table public.employees
  drop column date_of_birth,
  drop column base_salary,
  drop column department;

create table public.employee_documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  employee_id uuid not null,
  document_type text not null,
  title text not null,
  bucket text not null default 'employee-documents' check (bucket = 'employee-documents'),
  storage_path text not null unique,
  original_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  expires_on date,
  is_sensitive boolean not null default true,
  uploaded_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (id, company_id),
  constraint employee_document_company_fk foreign key (employee_id, company_id)
    references public.employees(id, company_id) on delete cascade
);

create table public.leave_types (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  code text not null,
  name text not null,
  annual_entitlement numeric(6,2) not null default 0 check (annual_entitlement >= 0),
  is_paid boolean not null default true,
  requires_attachment boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, code),
  unique (id, company_id)
);

insert into public.leave_types (company_id, code, name, annual_entitlement)
select id, 'ANNUAL', 'Annual leave', 30 from public.companies
on conflict (company_id, code) do nothing;

alter table public.leave_requests rename column starts_on to start_date;
alter table public.leave_requests rename column ends_on to end_date;
alter table public.leave_requests
  add column leave_type_id uuid,
  add column total_days numeric(6,2),
  add column approver_employee_id uuid,
  add column approved_at timestamptz,
  add column rejection_reason text,
  add column attachment_path text;

update public.leave_requests lr
set leave_type_id = lt.id,
    total_days = (lr.end_date - lr.start_date) + 1
from public.leave_types lt
where lt.company_id = lr.company_id and lt.code = 'ANNUAL';

alter table public.leave_requests
  alter column leave_type_id set not null,
  alter column total_days set not null,
  add constraint leave_type_company_fk foreign key (leave_type_id, company_id)
    references public.leave_types(id, company_id) on delete restrict,
  add constraint leave_approver_company_fk foreign key (approver_employee_id, company_id)
    references public.employees(id, company_id) on delete set null (approver_employee_id),
  add constraint positive_leave_days check (total_days > 0);

alter table public.leave_requests drop column leave_type;

create or replace function public.calculate_leave_days()
returns trigger language plpgsql set search_path = public
as $$
begin
  new.total_days := (new.end_date - new.start_date) + 1;
  return new;
end
$$;

create trigger calculate_leave_request_days
before insert or update of start_date, end_date on public.leave_requests
for each row execute function public.calculate_leave_days();

create table public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  employee_id uuid not null,
  attendance_date date not null,
  status text not null check (status in ('present','absent','late','half_day','remote','leave','holiday','weekend')),
  check_in timestamptz,
  check_out timestamptz,
  work_minutes integer check (work_minutes is null or work_minutes >= 0),
  notes text,
  source text not null default 'manual' check (source in ('manual','import','device','self_service')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, employee_id, attendance_date),
  unique (id, company_id),
  constraint attendance_employee_company_fk foreign key (employee_id, company_id)
    references public.employees(id, company_id) on delete cascade,
  constraint attendance_checkout_after_checkin check (check_out is null or check_in is null or check_out >= check_in)
);

create table public.employee_import_logs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  file_name text not null,
  file_size_bytes bigint not null check (file_size_bytes >= 0),
  mode text not null check (mode in ('create_only','create_and_update')),
  status text not null check (status in ('completed','completed_with_errors','failed')),
  total_rows integer not null default 0,
  created_rows integer not null default 0,
  updated_rows integer not null default 0,
  skipped_rows integer not null default 0,
  error_rows integer not null default 0,
  errors jsonb not null default '[]',
  imported_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 2. Hierarchy and guarded business operations.
-- ---------------------------------------------------------------------------

create or replace function public.current_employee_id()
returns uuid language sql stable security definer set search_path = public
as $$
  select e.id from public.employees e
  where e.company_id = public.current_company_id()
    and e.user_id = auth.uid() and e.archived_at is null
  limit 1
$$;

create or replace function public.is_employee_in_reporting_tree(target_employee_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  with recursive reports(id) as (
    select e.id from public.employees e
    where e.company_id = public.current_company_id()
      and e.manager_employee_id = public.current_employee_id()
      and e.archived_at is null
    union
    select e.id from public.employees e join reports r on e.manager_employee_id = r.id
    where e.company_id = public.current_company_id() and e.archived_at is null
  )
  select exists(select 1 from reports where id = target_employee_id)
$$;

create or replace function public.can_view_employee(target_employee_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select public.has_permission('hr.manage')
    or target_employee_id = public.current_employee_id()
    or public.is_employee_in_reporting_tree(target_employee_id)
$$;

create or replace function public.review_leave_request(
  request_id uuid,
  decision text,
  reviewer_note text default null
)
returns public.leave_requests
language plpgsql security definer set search_path = public
as $$
declare target public.leave_requests; reviewer uuid;
begin
  if decision not in ('approved','rejected') then raise exception 'invalid leave decision'; end if;
  select * into target from public.leave_requests
    where id = request_id and company_id = public.current_company_id() for update;
  if target.id is null then raise exception 'leave request not found'; end if;
  reviewer := public.current_employee_id();
  if not public.has_permission('hr.manage') and not public.is_employee_in_reporting_tree(target.employee_id) then
    raise exception 'not authorized';
  end if;
  if target.status <> 'pending' then raise exception 'leave request is no longer pending'; end if;
  update public.leave_requests set
    status = decision::public.record_status,
    approver_employee_id = reviewer,
    approved_by = auth.uid(), approved_at = now(),
    rejection_reason = case when decision = 'rejected' then nullif(trim(reviewer_note), '') else null end
  where id = request_id returning * into target;
  return target;
end
$$;

create or replace function public.cancel_my_leave_request(request_id uuid)
returns public.leave_requests
language plpgsql security definer set search_path = public
as $$
declare target public.leave_requests;
begin
  update public.leave_requests set status = 'cancelled'
  where id = request_id and company_id = public.current_company_id()
    and employee_id = public.current_employee_id() and status = 'pending'
  returning * into target;
  if target.id is null then raise exception 'pending leave request not found'; end if;
  return target;
end
$$;

revoke all on function public.current_employee_id() from public, anon;
revoke all on function public.is_employee_in_reporting_tree(uuid) from public, anon;
revoke all on function public.can_view_employee(uuid) from public, anon;
revoke all on function public.review_leave_request(uuid,text,text) from public, anon;
revoke all on function public.cancel_my_leave_request(uuid) from public, anon;
grant execute on function public.current_employee_id() to authenticated;
grant execute on function public.is_employee_in_reporting_tree(uuid) to authenticated;
grant execute on function public.can_view_employee(uuid) to authenticated;
grant execute on function public.review_leave_request(uuid,text,text) to authenticated;
grant execute on function public.cancel_my_leave_request(uuid) to authenticated;

-- Employee and manager roles need the HR workspace; RLS still limits rows.
insert into public.roles(company_id, name, display_name, description, is_system)
values (null, 'manager', 'Manager', 'Reporting-line employee and leave access', true)
on conflict (company_id, name) do nothing;

insert into public.role_permissions(role_id, permission_id)
select r.id, p.id from public.roles r cross join public.permissions p
where r.company_id is null and (
  (r.name = 'employee' and p.code in ('hr.view','hr.create')) or
  (r.name = 'manager' and p.code in ('dashboard.view','hr.view','hr.create','hr.approve','hr.export'))
)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 3. Row-level security. Every HR table is protected independently.
-- ---------------------------------------------------------------------------

alter table public.designations enable row level security;
alter table public.employee_sensitive_details enable row level security;
alter table public.employee_documents enable row level security;
alter table public.leave_types enable row level security;
alter table public.attendance_records enable row level security;
alter table public.employee_import_logs enable row level security;

drop policy if exists employee_select on public.employees;
drop policy if exists employee_write on public.employees;
drop policy if exists leave_select on public.leave_requests;
drop policy if exists leave_write on public.leave_requests;

create policy employee_scoped_select on public.employees for select to authenticated
using (company_id = public.current_company_id() and public.can_view_employee(id));
create policy employee_hr_insert on public.employees for insert to authenticated
with check (company_id = public.current_company_id() and public.has_permission('hr.manage'));
create policy employee_hr_update on public.employees for update to authenticated
using (company_id = public.current_company_id() and public.has_permission('hr.manage'))
with check (company_id = public.current_company_id() and public.has_permission('hr.manage'));
create policy employee_hr_delete on public.employees for delete to authenticated
using (company_id = public.current_company_id() and public.has_permission('hr.manage'));

create policy designation_scoped_select on public.designations for select to authenticated
using (company_id = public.current_company_id() and public.has_permission('hr.view'));
create policy designation_hr_manage on public.designations for all to authenticated
using (company_id = public.current_company_id() and public.has_permission('hr.manage'))
with check (company_id = public.current_company_id() and public.has_permission('hr.manage'));

create policy sensitive_hr_select on public.employee_sensitive_details for select to authenticated
using (company_id = public.current_company_id() and public.has_permission('hr.manage'));
create policy sensitive_hr_manage on public.employee_sensitive_details for all to authenticated
using (company_id = public.current_company_id() and public.has_permission('hr.manage'))
with check (company_id = public.current_company_id() and public.has_permission('hr.manage'));

create policy document_scoped_select on public.employee_documents for select to authenticated
using (
  company_id = public.current_company_id() and public.can_view_employee(employee_id)
  and (not is_sensitive or public.has_permission('hr.manage') or employee_id = public.current_employee_id())
);
create policy document_owner_or_hr_insert on public.employee_documents for insert to authenticated
with check (
  company_id = public.current_company_id() and uploaded_by = auth.uid()
  and (public.has_permission('hr.manage') or employee_id = public.current_employee_id())
  and (storage.foldername(storage_path))[1] = company_id::text
  and (storage.foldername(storage_path))[2] = employee_id::text
);
create policy document_owner_or_hr_delete on public.employee_documents for delete to authenticated
using (company_id = public.current_company_id() and (public.has_permission('hr.manage') or employee_id = public.current_employee_id()));

create policy leave_type_select on public.leave_types for select to authenticated
using (company_id = public.current_company_id() and public.has_permission('hr.view'));
create policy leave_type_hr_manage on public.leave_types for all to authenticated
using (company_id = public.current_company_id() and public.has_permission('hr.manage'))
with check (company_id = public.current_company_id() and public.has_permission('hr.manage'));

create policy leave_scoped_select on public.leave_requests for select to authenticated
using (company_id = public.current_company_id() and public.can_view_employee(employee_id));
create policy leave_self_insert on public.leave_requests for insert to authenticated
with check (
  company_id = public.current_company_id()
  and (employee_id = public.current_employee_id() or public.has_permission('hr.manage'))
  and status = 'pending'
);
create policy leave_hr_update on public.leave_requests for update to authenticated
using (company_id = public.current_company_id() and public.has_permission('hr.manage'))
with check (company_id = public.current_company_id() and public.has_permission('hr.manage'));
create policy leave_hr_delete on public.leave_requests for delete to authenticated
using (company_id = public.current_company_id() and public.has_permission('hr.manage'));

create policy attendance_scoped_select on public.attendance_records for select to authenticated
using (company_id = public.current_company_id() and public.can_view_employee(employee_id));
create policy attendance_hr_manage on public.attendance_records for all to authenticated
using (company_id = public.current_company_id() and public.has_permission('hr.manage'))
with check (company_id = public.current_company_id() and public.has_permission('hr.manage'));

create policy import_log_hr_select on public.employee_import_logs for select to authenticated
using (company_id = public.current_company_id() and public.has_permission('hr.manage'));
create policy import_log_hr_insert on public.employee_import_logs for insert to authenticated
with check (company_id = public.current_company_id() and imported_by = auth.uid() and public.has_permission('hr.manage'));

grant select, insert, update, delete on public.designations to authenticated;
grant select, insert, update, delete on public.employee_sensitive_details to authenticated;
grant select, insert, delete on public.employee_documents to authenticated;
grant select, insert, update, delete on public.leave_types to authenticated;
grant select, insert, update, delete on public.attendance_records to authenticated;
grant select, insert on public.employee_import_logs to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Private employee-document storage, update/audit triggers, and indexes.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'employee-documents', 'employee-documents', false, 10485760,
  array['application/pdf','image/png','image/jpeg','application/vnd.openxmlformats-officedocument.wordprocessingml.document']
)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy employee_document_object_read on storage.objects for select to authenticated
using (
  bucket_id = 'employee-documents'
  and exists (
    select 1 from public.employee_documents d
    where d.storage_path = name and d.company_id = public.current_company_id()
      and public.can_view_employee(d.employee_id)
      and (not d.is_sensitive or public.has_permission('hr.manage') or d.employee_id = public.current_employee_id())
  )
);
create policy employee_document_object_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'employee-documents'
  and (storage.foldername(name))[1] = public.current_company_id()::text
  and (
    public.has_permission('hr.manage')
    or (storage.foldername(name))[2] = public.current_employee_id()::text
  )
);
create policy employee_document_object_delete on storage.objects for delete to authenticated
using (
  bucket_id = 'employee-documents'
  and exists (
    select 1 from public.employee_documents d where d.storage_path = name
      and d.company_id = public.current_company_id()
      and (public.has_permission('hr.manage') or d.employee_id = public.current_employee_id())
  )
);

create trigger set_designations_updated_at before update on public.designations
for each row execute function public.set_updated_at();
create trigger set_employee_sensitive_details_updated_at before update on public.employee_sensitive_details
for each row execute function public.set_updated_at();
create trigger set_leave_types_updated_at before update on public.leave_types
for each row execute function public.set_updated_at();
create trigger set_attendance_records_updated_at before update on public.attendance_records
for each row execute function public.set_updated_at();

create trigger audit_designations after insert or update or delete on public.designations
for each row execute function public.capture_audit_event();
create trigger audit_employee_sensitive_details after insert or update or delete on public.employee_sensitive_details
for each row execute function public.capture_audit_event();
create trigger audit_employee_documents after insert or update or delete on public.employee_documents
for each row execute function public.capture_audit_event();
create trigger audit_leave_types after insert or update or delete on public.leave_types
for each row execute function public.capture_audit_event();
create trigger audit_attendance_records after insert or update or delete on public.attendance_records
for each row execute function public.capture_audit_event();
create trigger audit_employee_import_logs after insert or update or delete on public.employee_import_logs
for each row execute function public.capture_audit_event();

create index employees_company_status_name_idx on public.employees(company_id, status, full_name);
create index employees_manager_idx on public.employees(company_id, manager_employee_id) where archived_at is null;
create index employees_department_idx on public.employees(company_id, department_id) where archived_at is null;
create index designations_company_department_idx on public.designations(company_id, department_id, is_active);
create index documents_employee_created_idx on public.employee_documents(employee_id, created_at desc);
create index leave_requests_employee_dates_idx on public.leave_requests(employee_id, start_date desc);
create index leave_requests_company_status_idx on public.leave_requests(company_id, status, start_date);
create index attendance_employee_date_idx on public.attendance_records(employee_id, attendance_date desc);
create index attendance_company_date_status_idx on public.attendance_records(company_id, attendance_date desc, status);
create index import_logs_company_created_idx on public.employee_import_logs(company_id, created_at desc);

commit;
