-- Eparts: numeração transacional por empresa.
-- O contador é atualizado na mesma transação do pedido: se a gravação falhar,
-- o contador também sofre rollback e o próximo pedido reutiliza esse número.
-- Pedidos já existentes e cancelados preservam seus números.

begin;

lock table public.eparts_sales in access exclusive mode;

create table if not exists public.eparts_order_counters (
  company_id uuid primary key references public.companies(id) on delete cascade,
  last_number bigint not null default 0 check (last_number >= 0),
  updated_at timestamptz not null default now()
);

alter table public.eparts_order_counters enable row level security;
revoke all on public.eparts_order_counters from public, anon, authenticated;

-- Inicializa os contadores a partir dos números já gravados, sem alterar pedidos.
insert into public.eparts_order_counters(company_id, last_number)
select company_id, coalesce(max(order_number), 0)
from public.eparts_sales
group by company_id
on conflict (company_id) do update
set last_number = greatest(public.eparts_order_counters.last_number, excluded.last_number),
    updated_at = now();

-- Remove a sequência não transacional da coluna. O trigger abaixo passa a
-- atribuir todos os números, inclusive para inserts feitos por novas RPCs.
alter table public.eparts_sales
  alter column order_number drop identity if exists;

create or replace function public.eparts_assign_transactional_order_number()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
begin
  if new.company_id is null then
    raise exception 'A empresa do pedido é obrigatória.';
  end if;

  insert into public.eparts_order_counters(company_id, last_number, updated_at)
  values (new.company_id, 1, now())
  on conflict (company_id) do update
    set last_number = public.eparts_order_counters.last_number + 1,
        updated_at = now()
  returning last_number into new.order_number;

  return new;
end;
$function$;

revoke all on function public.eparts_assign_transactional_order_number() from public, anon, authenticated;

drop trigger if exists eparts_assign_transactional_order_number on public.eparts_sales;
create trigger eparts_assign_transactional_order_number
before insert on public.eparts_sales
for each row
execute function public.eparts_assign_transactional_order_number();

commit;
