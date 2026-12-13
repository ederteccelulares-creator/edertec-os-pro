create or replace function public.eparts_public_customer_details(p_company_id uuid, p_customer_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_phone text;
  v_customer jsonb;
begin
  v_phone := regexp_replace(coalesce(p_customer_phone, ''), '[^0-9]', '', 'g');
  if length(v_phone) < 10 or length(v_phone) > 15 then
    raise exception 'Informe um telefone válido com DDD.';
  end if;
  if p_company_id <> '336c5941-6f23-418e-968e-730442650d98'::uuid then
    raise exception 'Catálogo não encontrado.';
  end if;
  select jsonb_build_object('name', c.name, 'email', c.email)
    into v_customer
  from public.eparts_customers c
  where c.company_id = p_company_id
    and regexp_replace(coalesce(c.phone, ''), '[^0-9]', '', 'g') = v_phone
  order by c.created_at desc
  limit 1;
  return v_customer;
end;
$function$;
revoke all on function public.eparts_public_customer_details(uuid,text) from public;
grant execute on function public.eparts_public_customer_details(uuid,text) to anon, authenticated;
