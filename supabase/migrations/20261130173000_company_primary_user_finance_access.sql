alter table public.companies
  add column if not exists primary_user_id uuid references auth.users(id) on delete set null;

update public.companies c
set primary_user_id = cm.user_id
from public.company_members cm
where cm.company_id = c.id and cm.role = 'owner' and cm.is_active = true and c.primary_user_id is null;

update public.companies c
set primary_user_id = e.user_id
from public.employees e join auth.users u on u.id = e.user_id
where e.company_id = c.id and e.is_active = true and e.user_id is not null
  and lower(trim(coalesce(e.email,''))) = lower(trim(coalesce(u.email,'')))
  and nullif(trim(coalesce(e.email,'')),'') is not null and c.primary_user_id is null;

create or replace function public.has_company_finance_access(target_company_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and (
    public.has_company_role(target_company_id, array['owner','manager','finance']::text[])
    or exists (select 1 from public.companies c where c.id=target_company_id and c.primary_user_id=auth.uid())
  );
$$;
revoke all on function public.has_company_finance_access(uuid) from public;
grant execute on function public.has_company_finance_access(uuid) to authenticated;

do $$
declare fn record; definition text; updated text;
begin
  for fn in select p.oid,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='register_company'
  loop
    definition := pg_get_functiondef(fn.oid);
    updated := replace(definition,
      'insert into public.companies(name, tax_id, phone, status)',
      'insert into public.companies(name, tax_id, phone, status, primary_user_id)');
    updated := replace(updated,
      'values(trim(company_name), normalized_tax_id, nullif(trim(main_phone), ''''), ''active'')',
      'values(trim(company_name), normalized_tax_id, nullif(trim(main_phone), ''''), ''active'', current_user_id)');
    if updated=definition then raise exception 'Não foi possível atualizar register_company para registrar titular'; end if;
    execute updated;
  end loop;
end $$;
notify pgrst, 'reload schema';