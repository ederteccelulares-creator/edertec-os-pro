-- Align the public catalog category label and stock quantity projection.
DROP FUNCTION IF EXISTS public.eparts_public_catalog(uuid);
CREATE FUNCTION public.eparts_public_catalog(p_company_id uuid)
 RETURNS TABLE(product_id uuid, name text, description text, sku text, image_url text, sale_price numeric, brand_name text, in_stock boolean, category_name text, stock_quantity integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 select p.id,p.name,p.description,p.sku,p.image_url,p.sale_price,b.name,(p.stock_quantity>0),cat.name,p.stock_quantity::integer
 from public.eparts_products p
 join public.companies c on c.id=p.company_id
 left join public.eparts_brands b on b.id=p.brand_id and b.company_id=p.company_id
 left join public.eparts_categories cat on cat.id=p.category_id and cat.company_id=p.company_id
 where p.company_id=p_company_id
   and c.id='336c5941-6f23-418e-968e-730442650d98'::uuid
   and c.status='active' and p.is_active=true and p.show_in_catalog=true
 order by p.name;
$function$;

revoke all on function public.eparts_public_catalog(uuid) from public;
grant execute on function public.eparts_public_catalog(uuid) to anon,authenticated;
