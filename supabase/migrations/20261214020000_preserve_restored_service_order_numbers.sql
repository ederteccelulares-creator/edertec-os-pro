-- Preserve explicit OS numbers during backup restore/import while keeping
-- normal inserts on the per-company atomic sequence.
begin;

create or replace function public.assign_company_service_order_number()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.company_id is null then
    raise exception 'company_id is required to generate the service order number';
  end if;

  if new.order_number is not null and new.order_number > 0 then
    insert into public.company_service_order_counters(company_id, last_number)
    values (new.company_id, new.order_number)
    on conflict (company_id) do update
      set last_number = greatest(public.company_service_order_counters.last_number, excluded.last_number),
          updated_at = now();
    return new;
  end if;

  insert into public.company_service_order_counters(company_id, last_number)
  values (new.company_id, 1)
  on conflict (company_id) do update
    set last_number = public.company_service_order_counters.last_number + 1,
        updated_at = now()
  returning last_number into new.order_number;

  return new;
end;
$$;

revoke all on function public.assign_company_service_order_number() from public, anon, authenticated;
commit;
