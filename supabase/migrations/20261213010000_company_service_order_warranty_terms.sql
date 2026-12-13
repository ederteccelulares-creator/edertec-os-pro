-- Store each company's custom warranty wording for service-order printouts.
alter table public.companies
  add column if not exists service_order_warranty_terms text;

-- Replace the profile RPC with a version that also saves warranty wording.
drop function if exists public.update_company_profile(uuid, text, text, text, text, text, text);

create or replace function public.update_company_profile(
  p_company_id uuid,
  p_name text,
  p_legal_name text default null,
  p_tax_id text default null,
  p_email text default null,
  p_phone text default null,
  p_logo_url text default null,
  p_warranty_terms text default null
)
returns public.companies
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_company public.companies;
begin
  if auth.uid() is null then
    raise exception 'Sessão inválida. Entre novamente no sistema.';
  end if;

  if length(btrim(coalesce(p_name, ''))) < 2 then
    raise exception 'Informe o nome da assistência.';
  end if;

  if length(coalesce(p_warranty_terms, '')) > 600 then
    raise exception 'O termo de garantia deve ter no máximo 600 caracteres.';
  end if;

  if not exists (
    select 1
    from public.company_members cm
    where cm.company_id = p_company_id
      and cm.user_id = auth.uid()
      and cm.is_active = true
      and cm.role in ('owner', 'admin')
  ) then
    raise exception 'Você não tem permissão para alterar os dados desta empresa.';
  end if;

  update public.companies c
  set name = btrim(p_name),
      legal_name = nullif(btrim(coalesce(p_legal_name, '')), ''),
      tax_id = nullif(btrim(coalesce(p_tax_id, '')), ''),
      email = nullif(btrim(coalesce(p_email, '')), ''),
      phone = nullif(btrim(coalesce(p_phone, '')), ''),
      logo_url = nullif(btrim(coalesce(p_logo_url, '')), ''),
      service_order_warranty_terms = nullif(btrim(coalesce(p_warranty_terms, '')), ''),
      updated_at = now()
  where c.id = p_company_id
  returning c.* into v_company;

  if not found then
    raise exception 'Empresa não encontrada.';
  end if;

  return v_company;
end;
$$;

revoke all on function public.update_company_profile(uuid, text, text, text, text, text, text, text) from public;
grant execute on function public.update_company_profile(uuid, text, text, text, text, text, text, text) to authenticated;
