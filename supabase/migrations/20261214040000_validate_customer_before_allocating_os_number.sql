-- Validate required customer data before consuming a company's OS sequence.
-- This prevents rejected INSERT attempts from leaving gaps in the counter.
-- Existing OS numbers and counters are not modified.
begin;

create or replace function public.assign_company_service_order_number()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.customer_id is null then
    raise exception 'Selecione um cliente antes de criar a ordem de serviço.'
      using errcode = '23502';
  end if;

  if new.company_id is null then
    raise exception 'company_id is required to generate the service order number';
  end if;

  -- Preserve explicit numbers used by backup restore/import.
  if new.order_number is not null and new.order_number > 0 then
    insert into public.company_service_order_counters(company_id, last_number)
    values (new.company_id, new.order_number)
    on conflict (company_id) do update
      set last_number = greatest(public.company_service_order_counters.last_number, excluded.last_number),
          updated_at = now();
    return new;
  end if;

  -- Atomic, company-scoped allocation for ordinary new orders.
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
