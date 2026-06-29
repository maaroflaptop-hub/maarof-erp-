begin;

insert into public.permissions(code, module, action, description)
values ('calendar.approve', 'calendar', 'approve', 'Approve Sales calendar leave')
on conflict (code) do nothing;

delete from public.role_permissions rp
using public.roles r, public.permissions p
where rp.role_id = r.id
  and rp.permission_id = p.id
  and r.company_id is null
  and r.name in ('sales_hod', 'sales_manager', 'sales_representative')
  and (p.module in ('hr', 'finance', 'shipping') or p.code in ('reports.view', 'reports.export'));

insert into public.role_permissions(role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on (
  (r.name = 'sales_hod' and p.code in ('dashboard.view','sales.manage','performance.view','performance.manage','performance.export','calendar.view','calendar.create','calendar.update','calendar.assign','calendar.approve','reminders.view')) or
  (r.name = 'sales_manager' and p.code in ('dashboard.view','sales.manage','performance.manage','performance.export','calendar.view','calendar.create','calendar.update','calendar.assign','calendar.approve')) or
  (r.name = 'sales_representative' and p.code in ('dashboard.view','sales.view','sales.create','sales.update','sales.export','performance.view','performance.export','calendar.view','calendar.create','calendar.update'))
)
where r.company_id is null
on conflict do nothing;

commit;
