create unique index if not exists eparts_categories_id_company_uidx on public.eparts_categories(id,company_id);
alter table public.eparts_products add column if not exists category_id uuid;
do $$ begin
 if not exists(select 1 from pg_constraint where conname='eparts_products_category_company_fk') then
  alter table public.eparts_products add constraint eparts_products_category_company_fk
   foreign key(category_id,company_id) references public.eparts_categories(id,company_id);
 end if;
end $$;
create index if not exists eparts_products_company_category_idx on public.eparts_products(company_id,category_id);
drop function if exists public.eparts_public_catalog(uuid);
create function public.eparts_public_catalog(p_company_id uuid)
returns table(product_id uuid,name text,description text,sku text,image_url text,sale_price numeric,brand_name text,in_stock boolean,category_name text)
language sql stable security definer set search_path=public
as $$
 select p.id,p.name,p.description,p.sku,p.image_url,p.sale_price,b.name,(p.stock_quantity>0),cat.name
 from public.eparts_products p
 join public.companies c on c.id=p.company_id
 left join public.eparts_brands b on b.id=p.brand_id and b.company_id=p.company_id
 left join public.eparts_categories cat on cat.id=p.category_id and cat.company_id=p.company_id
 where p.company_id=p_company_id
   and c.id='336c5941-6f23-418e-968e-730442650d98'::uuid
   and c.status='active' and p.is_active=true and p.show_in_catalog=true
 order by p.name;
$$;
revoke all on function public.eparts_public_catalog(uuid) from public;
grant execute on function public.eparts_public_catalog(uuid) to anon,authenticated;

create or replace function public.eparts_public_categories(p_company_id uuid)
returns table(id uuid,name text)
language sql stable security definer set search_path=public
as $$
 select cat.id,cat.name
 from public.eparts_categories cat
 join public.companies c on c.id=cat.company_id
 where cat.company_id=p_company_id
   and c.id='336c5941-6f23-418e-968e-730442650d98'::uuid
   and c.status='active' and cat.is_active=true
 order by cat.name;
$$;
revoke all on function public.eparts_public_categories(uuid) from public;
grant execute on function public.eparts_public_categories(uuid) to anon,authenticated;
