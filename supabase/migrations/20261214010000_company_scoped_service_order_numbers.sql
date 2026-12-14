-- Keep service-order numbering independent for each company.
-- Branches belonging to the same company share one sequence.
-- Existing order numbers are preserved; each company's next number starts
-- at MAX(existing order_number) + 1 (or 1 when it has no orders).

begin;

lock table public.service_orders in share row exclusive mode;

create table if not exists public.company_service_order_counters (
  company_id uuid primary key,
  last_number bigint not null default 0 check (last_number >= 0),
  updated_at timestamptz not null default now()
);

-- Seed counters from existing data without changing any existing OS number.
insert into public.company_service_order_counters(company_id, last_number)
select company_id, coalesce(max(order_number), 0)
from public.service_orders
group by company_id
on conflict (company_id) do update
set last_number = greatest(
  public.company_service_order_counters.last_number,
  excluded.last_number
),
updated_at = now();

-- Numbers are unique inside a company, but may repeat across companies.
create unique index if not exists service_orders_company_order_number_uidx
  on public.service_orders(company_id, order_number);

alter table public.company_service_order_counters enable row level security;
revoke all on public.company_service_order_counters from anon, authenticated;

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

  insert into public.company_service_order_counters(company_id, last_number)
  values (new.company_id, 1)
  on conflict (company_id) do update
    set last_number = public.company_service_order_counters.last_number + 1,
        updated_at = now()
  returning last_number into new.order_number;

  return new;
end;
$$;

drop trigger if exists service_orders_assign_company_number on public.service_orders;
create trigger service_orders_assign_company_number
before insert on public.service_orders
for each row execute function public.assign_company_service_order_number();

revoke all on function public.assign_company_service_order_number() from public, anon, authenticated;

commit;
