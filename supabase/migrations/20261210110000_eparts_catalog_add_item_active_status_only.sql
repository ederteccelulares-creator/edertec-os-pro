create or replace function public.eparts_add_catalog_order_item(
  p_company_id uuid,p_sale_id uuid,p_product_id uuid,p_quantity numeric
) returns jsonb
language plpgsql security definer set search_path=public
as $function$
declare
  v_sale public.eparts_sales%rowtype;
  v_product public.eparts_products%rowtype;
  v_unit_price numeric(12,2);
  v_line_total numeric(12,2);
  v_commission numeric(12,2);
  v_supplier_amount numeric(12,2);
  v_is_promotional boolean:=false;
begin
  if auth.uid() is null or not exists(
    select 1 from public.company_members m
    where m.company_id=p_company_id and m.user_id=auth.uid()
      and m.is_active=true and m.role in('owner','admin','manager')
  ) then raise exception 'Sem permissão para adicionar itens aos pedidos.'; end if;
  if p_quantity is null or p_quantity<=0 or p_quantity>100000 then raise exception 'Informe uma quantidade válida.'; end if;
  select * into v_sale from public.eparts_sales where id=p_sale_id and company_id=p_company_id for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if v_sale.source<>'catalog' then raise exception 'Só é possível adicionar itens a pedidos recebidos pelo catálogo.'; end if;
  if v_sale.status not in('pending','confirmed','processing') then raise exception 'Só é possível adicionar itens antes do envio ou da conclusão do pedido.'; end if;
  if v_sale.payment_status<>'pending' then raise exception 'Este pedido já possui pagamento registrado. Não é possível adicionar itens sem ajustar o pagamento.'; end if;
  if v_sale.stock_restored_at is not null then raise exception 'O estoque deste pedido já foi devolvido. Não é possível adicionar itens.'; end if;
  select * into v_product from public.eparts_products where id=p_product_id and company_id=p_company_id and is_active=true for update;
  if not found then raise exception 'Produto não encontrado ou inativo.'; end if;
  if v_product.stock_quantity<p_quantity then raise exception 'Estoque insuficiente para: %.',v_product.name; end if;
  v_is_promotional:=v_product.promotion_price is not null
    and (v_product.promotion_starts_at is null or v_product.promotion_starts_at<=now())
    and (v_product.promotion_ends_at is null or v_product.promotion_ends_at>now());
  v_unit_price:=case when v_is_promotional then v_product.promotion_price else v_product.sale_price end;
  v_line_total:=round(v_unit_price*p_quantity,2);
  v_commission:=round(v_line_total*v_sale.eparts_commission_rate/100,2);
  v_supplier_amount:=v_line_total-v_commission;
  insert into public.eparts_sale_items(company_id,sale_id,product_id,supplier_id,product_name,sku,quantity,unit_price,line_total,eparts_commission_amount,supplier_amount,original_unit_price,is_promotional)
  values(p_company_id,p_sale_id,v_product.id,v_product.supplier_id,v_product.name,v_product.sku,p_quantity,v_unit_price,v_line_total,v_commission,v_supplier_amount,case when v_is_promotional then v_product.sale_price else null end,v_is_promotional);
  update public.eparts_products set stock_quantity=stock_quantity-p_quantity,updated_at=now() where id=p_product_id and company_id=p_company_id;
  update public.eparts_sales set subtotal=subtotal+v_line_total,total_amount=total_amount+v_line_total,eparts_commission_amount=eparts_commission_amount+v_commission,supplier_amount=supplier_amount+v_supplier_amount,updated_at=now()
  where id=p_sale_id and company_id=p_company_id returning total_amount,eparts_commission_amount,supplier_amount into v_sale.total_amount,v_sale.eparts_commission_amount,v_sale.supplier_amount;
  return jsonb_build_object('product_name',v_product.name,'quantity',p_quantity,'line_total',v_line_total,'total_amount',v_sale.total_amount,'eparts_commission_amount',v_sale.eparts_commission_amount,'supplier_amount',v_sale.supplier_amount);
end;
$function$;
revoke all on function public.eparts_add_catalog_order_item(uuid,uuid,uuid,numeric) from public,anon;
grant execute on function public.eparts_add_catalog_order_item(uuid,uuid,uuid,numeric) to authenticated;