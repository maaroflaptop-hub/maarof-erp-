-- Run this once if the original migration failed while seeding global roles.
create or replace function public.capture_audit_event() returns trigger language plpgsql security definer set search_path = public as $$
declare actor_org uuid; old_json jsonb; new_json jsonb; entity text;
begin
  actor_org := coalesce((case when tg_op = 'DELETE' then old.organization_id else new.organization_id end), public.current_organization_id());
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

insert into public.roles(organization_id,name,display_name,description,is_system) values
  (null,'super_admin','Super admin','Unrestricted tenant administration',true),
  (null,'finance_manager','Finance manager','Finance workflows and approvals',true),
  (null,'sales_manager','Sales manager','Sales and customer operations',true),
  (null,'hr_manager','HR manager','People operations',true),
  (null,'operations','Operations','Sales fulfilment and shipping',true),
  (null,'employee','Employee','Personal HR access',true),
  (null,'auditor','Auditor','Read-only cross-functional access',true)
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
