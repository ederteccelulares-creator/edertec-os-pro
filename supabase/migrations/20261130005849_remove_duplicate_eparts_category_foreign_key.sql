-- Keep one company-scoped product/category foreign key.
alter table public.eparts_products
  drop constraint if exists eparts_products_category_company_fk;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.eparts_products'::regclass
      and conname='eparts_products_category_id_company_id_fkey'
  ) then
    alter table public.eparts_products
      add constraint eparts_products_category_id_company_id_fkey
      foreign key (category_id,company_id)
      references public.eparts_categories(id,company_id);
  end if;
end
$$;
