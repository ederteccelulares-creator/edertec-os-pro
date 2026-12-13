create or replace function public.eparts_public_customer_name_preview(p_company_id uuid, p_customer_phone text)
returns text
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_phone text;
  v_name text;
  v_first text;
  v_last text;
begin
  v_phone := regexp_replace(coalesce(p_customer_phone, ''), '[^0-9]', '', 'g');
  if length(v_phone) < 10 or length(v_phone) > 15 then
    raise exception 'Informe um telefone válido com DDD.';
  end if;
  if p_company_id <> '336c5941-6f23-418e-968e-730442650d98'::uuid then
    raise exception 'Catálogo não encontrado.';
  end if;
  select c.name into v_name
  from public.eparts_customers c
  where c.company_id = p_company_id
    and regexp_replace(coalesce(c.phone, ''), '[^0-9]', '', 'g') = v_phone
  order by c.created_at desc
  limit 1;
  if v_name is null then return null; end if;
  v_first := split_part(trim(v_name), ' ', 1);
  v_last := nullif(split_part(trim(v_name), ' ', array_length(string_to_array(trim(v_name), ' '), 1)), v_first);
  if v_last is null then return v_first || ' •••'; end if;
  return v_first || ' ' || left(v_last, 1) || '•••';
end;
$function$;
revoke all on function public.eparts_public_customer_name_preview(uuid,text) from public;
grant execute on function public.eparts_public_customer_name_preview(uuid,text) to anon, authenticated;
