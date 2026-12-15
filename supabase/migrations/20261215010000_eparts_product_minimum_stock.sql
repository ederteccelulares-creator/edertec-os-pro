-- Eparts: estoque mínimo por produto.
-- Adiciona a coluna de forma compatível com produtos já cadastrados.
alter table public.eparts_products
  add column if not exists minimum_stock numeric(12,3) not null default 0;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'eparts_products_minimum_stock_check'
      and conrelid = 'public.eparts_products'::regclass
  ) then
    alter table public.eparts_products
      add constraint eparts_products_minimum_stock_check
      check (minimum_stock >= 0);
  end if;
end
$$;

comment on column public.eparts_products.minimum_stock
  is 'Quantidade mínima de estoque configurada para alertas no Eparts.';
