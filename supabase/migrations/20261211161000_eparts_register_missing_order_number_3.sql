create table if not exists public.eparts_order_number_gaps (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  order_number bigint not null check (order_number > 0),
  status text not null default 'not_generated' check (status = 'not_generated'),
  reason text not null,
  note text not null,
  created_at timestamptz not null default now(),
  constraint eparts_order_number_gaps_company_number_key unique (company_id, order_number)
);

alter table public.eparts_order_number_gaps enable row level security;
revoke all on public.eparts_order_number_gaps from public, anon, authenticated;

create or replace function public.eparts_prevent_order_gap_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  raise exception 'Registros de lacunas de numeracao do Eparts sao imutaveis.';
end;
$$;

revoke all on function public.eparts_prevent_order_gap_mutation() from public, anon, authenticated;

drop trigger if exists eparts_order_number_gaps_immutable on public.eparts_order_number_gaps;
create trigger eparts_order_number_gaps_immutable
before update or delete on public.eparts_order_number_gaps
for each row execute function public.eparts_prevent_order_gap_mutation();

comment on table public.eparts_order_number_gaps is
'Registro de numeros de pedido que nunca foram gerados; nao representa venda ou pedido comercial.';

insert into public.eparts_order_number_gaps
  (company_id, order_number, status, reason, note)
select
  '336c5941-6f23-418e-968e-730442650d98'::uuid,
  3,
  'not_generated',
  'Lacuna historica anterior a implantacao da numeracao transacional.',
  'O pedido numero 3 nao existe e nao deve ser reutilizado. Este registro e apenas de controle de numeracao; nao representa venda, pedido pago ou pedido cancelado.'
where not exists (
  select 1 from public.eparts_sales
  where company_id = '336c5941-6f23-418e-968e-730442650d98'::uuid
    and order_number = 3
)
on conflict (company_id, order_number) do nothing;
