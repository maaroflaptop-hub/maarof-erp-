begin;

insert into public.roles(company_id, name, display_name, description, is_system)
values
  (null, 'finance_hod', 'Finance head of department', 'Department-wide Finance control and approvals', true),
  (null, 'finance_manager', 'Finance manager', 'Finance operational management and approvals', true),
  (null, 'finance_representative', 'Finance representative', 'Finance operational records without approvals', true),
  (null, 'finance_employee', 'Finance employee', 'Read-only finance workspace access', true)
on conflict (company_id, name) do nothing;

delete from public.role_permissions rp
using public.roles r
where rp.role_id = r.id
  and r.company_id is null
  and r.name in ('finance_hod', 'finance_manager', 'finance_representative', 'finance_employee', 'finance_admin', 'finance_staff');

insert into public.role_permissions(role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on (
  (r.name = 'finance_hod' and p.code in ('dashboard.view','finance.manage','finance.approve','finance.export','sales.view','reports.view','reports.export')) or
  (r.name = 'finance_manager' and p.code in ('dashboard.view','finance.view','finance.create','finance.update','finance.approve','finance.export','sales.view','reports.view','reports.export')) or
  (r.name = 'finance_representative' and p.code in ('dashboard.view','finance.view','finance.create','finance.update','finance.export','sales.view')) or
  (r.name = 'finance_employee' and p.code in ('dashboard.view','finance.view'))
)
where r.company_id is null
on conflict do nothing;

commit;
