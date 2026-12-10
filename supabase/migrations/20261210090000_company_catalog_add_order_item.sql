create or replace function public.company_catalog_add_order_item(
  p_company_id uuid,
  p_order_id uuid,
  p_product_id uuid,
  p_quantity numeric
) returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_order public.company_catalog_orders%rowtype;
  v_product public.products%rowtype;
  v_line_total numeric(12,2);
  v_subtotal numeric(12,2);
begin
  if not public.has_company_role(p_company_id, array['owner','admin','manager']) then
    raise exception 'Sem permissão para adicionar itens a este pedido.';
  end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity > 100000 then
    raise exception 'Informe uma quantidade válida.';
  end if;
  select * into v_order from public.company_catalog_orders
  where company_id = p_company_id and id = p_order_id for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if v_order.status in ('rejected','cancelled','completed') then
    raise exception 'Não é possível adicionar itens a um pedido encerrado.';
  end if;
  select * into v_product from public.products
  where company_id = p_company_id and id = p_product_id and is_active = true for update;
  if not found then raise exception 'Produto não encontrado ou indisponível.'; end if;
  if v_product.stock_quantity < p_quantity then
    raise exception 'Estoque insuficiente para %.', v_product.name;
  end if;
  v_line_total := round(v_product.sale_price * p_quantity, 2);
  insert into public.company_catalog_order_items(
    company_id, order_id, product_id, product_name, sku, unit_price, quantity, line_total
  ) values (
    p_company_id, p_order_id, v_product.id, v_product.name, v_product.sku,
    v_product.sale_price, p_quantity, v_line_total
  );
  update public.products set stock_quantity = stock_quantity - p_quantity
  where company_id = p_company_id and id = p_product_id;
  update public.company_catalog_orders
  set subtotal = subtotal + v_line_total, updated_at = now()
  where company_id = p_company_id and id = p_order_id
  returning subtotal into v_subtotal;
  return jsonb_build_object('product_name',v_product.name,'quantity',p_quantity,'line_total',v_line_total,'subtotal',v_subtotal);
end;
$function$;
revoke all on function public.company_catalog_add_order_item(uuid,uuid,uuid,numeric) from public, anon;
grant execute on function public.company_catalog_add_order_item(uuid,uuid,uuid,numeric) to authenticated;
