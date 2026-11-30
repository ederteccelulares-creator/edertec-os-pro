-- Expose only the available unit count in the public EPARTS catalog.
-- The catalog remains restricted to the EPARTS company and active, visible products.
drop function if exists public.eparts_public_catalog(uuid);

create function public.eparts_public_catalog(p_company_id uuid)
returns table(
  product_id uuid,
  name text,
  description text,
  sku text,
  image_url text,
  sale_price numeric,
  brand_name text,
  stock_quantity integer,
  in_stock boolean
)
language sql
stable
security definer
set search_path=public
as $$
  select
    p.id,
    p.name,
    p.description,
    p.sku,
    p.image_url,
    p.sale_price,
    b.name,
    greatest(coalesce(p.stock_quantity, 0), 0)::integer,
    coalesce(p.stock_quantity, 0) > 0
  from public.eparts_products p
  join public.companies c
    on c.id = p.company_id
  left join public.eparts_brands b
    on b.id = p.brand_id
   and b.company_id = p.company_id
  where p.company_id = p_company_id
    and c.id = '336c5941-6f23-418e-968e-730442650d98'::uuid
    and c.status = 'active'
    and p.is_active = true
    and p.show_in_catalog = true
  order by p.name;
$$;

revoke all on function public.eparts_public_catalog(uuid) from public;
grant execute on function public.eparts_public_catalog(uuid) to anon, authenticated;
