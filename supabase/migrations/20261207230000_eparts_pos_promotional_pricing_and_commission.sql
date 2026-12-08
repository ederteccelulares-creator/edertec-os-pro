-- EPARTS: preço promocional no PDV, histórico identificável e repasse de 12% sobre o valor efetivamente vendido.
-- Guarda os dados da promoção no item da venda para que o histórico não dependa do preço atual do produto.
alter table public.eparts_sale_items
  add column if not exists original_unit_price numeric(12,2),
  add column if not exists is_promotional boolean not null default false;

update public.eparts_sale_items set original_unit_price=unit_price where original_unit_price is null;
create or replace function public.eparts_finalize_pos_sale(
 p_company_id uuid,p_items jsonb,p_payment_method text,
 p_customer_name text default 'Consumidor final',p_discount numeric default 0,p_notes text default null
) returns uuid
language plpgsql security definer set search_path=public
as $$
declare
 v_sale_id uuid; v_product public.eparts_products%rowtype; v_group record;
 v_qty numeric(12,3); v_line numeric(12,2); v_item_discount numeric(12,2);
 v_unit_price numeric(12,2); v_is_promotional boolean:=false;
 v_subtotal numeric(12,2):=0; v_discount numeric(12,2):=round(coalesce(p_discount,0),2);
 v_remaining_discount numeric(12,2); v_remaining_gross numeric(12,2);
 v_commission numeric(12,2):=0; v_supplier numeric(12,2):=0; v_before numeric(12,3);
begin
 if auth.uid() is null or not exists(select 1 from public.company_members m
  where m.company_id=p_company_id and m.user_id=auth.uid() and m.is_active=true and m.role in('owner','admin','manager'))
 then raise exception 'Sem permissão para operar o PDV da EPARTS.'; end if;
 if p_company_id<>'336c5941-6f23-418e-968e-730442650d98'::uuid then raise exception 'Este PDV pertence exclusivamente à EPARTS.'; end if;
 if p_payment_method not in('pix','cash','card') then raise exception 'Forma de pagamento inválida.'; end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Adicione pelo menos um produto à venda.'; end if;
 if v_discount<0 then raise exception 'Desconto inválido.'; end if;

 -- Bloqueia os produtos em ordem estável e valida estoque antes de registrar a venda.
 for v_group in
  select (value->>'product_id')::uuid product_id,sum((value->>'quantity')::numeric) quantity
  from jsonb_array_elements(p_items) group by (value->>'product_id')::uuid order by (value->>'product_id')::uuid
 loop
  if coalesce(v_group.quantity,0)<=0 then raise exception 'Quantidade inválida.'; end if;
  select * into v_product from public.eparts_products where id=v_group.product_id and company_id=p_company_id and is_active=true for update;
  if not found then raise exception 'Produto não encontrado ou inativo.'; end if;
  if v_product.stock_quantity<v_group.quantity then raise exception 'Estoque insuficiente para % (disponível: %).',v_product.name,v_product.stock_quantity; end if;
 end loop;

 -- Subtotal calculado com promoção somente quando ela já começou e ainda não terminou.
 for v_group in
  select (value->>'product_id')::uuid product_id,sum((value->>'quantity')::numeric) quantity
  from jsonb_array_elements(p_items) group by (value->>'product_id')::uuid order by (value->>'product_id')::uuid
 loop
  select * into v_product from public.eparts_products where id=v_group.product_id and company_id=p_company_id;
  v_unit_price:=case when v_product.promotion_price is not null
    and (v_product.promotion_starts_at is null or v_product.promotion_starts_at<=now())
    and (v_product.promotion_ends_at is null or v_product.promotion_ends_at>now())
    then v_product.promotion_price else v_product.sale_price end;
  v_subtotal:=v_subtotal+round(v_unit_price*v_group.quantity,2);
 end loop;
 if v_discount>v_subtotal then raise exception 'Desconto não pode superar o subtotal.'; end if;
 v_remaining_discount:=v_discount; v_remaining_gross:=v_subtotal;

 insert into public.eparts_sales(company_id,source,status,payment_status,payment_method,subtotal,discount,total_amount,
  eparts_commission_rate,eparts_commission_amount,supplier_amount,customer_name,notes)
 values(p_company_id,'pos','confirmed','paid',p_payment_method,v_subtotal,v_discount,v_subtotal-v_discount,
  12.00,0,0,coalesce(nullif(trim(p_customer_name),''),'Consumidor final'),p_notes)
 returning id into v_sale_id;

 -- Persiste o preço promocional como unit_price; distribui eventual desconto manual por item.
 for v_group in
  select (value->>'product_id')::uuid product_id,sum((value->>'quantity')::numeric) quantity
  from jsonb_array_elements(p_items) group by (value->>'product_id')::uuid order by (value->>'product_id')::uuid
 loop
  select * into v_product from public.eparts_products where id=v_group.product_id and company_id=p_company_id for update;
  v_qty:=v_group.quantity;
  v_is_promotional:=v_product.promotion_price is not null
    and v_product.promotion_price<v_product.sale_price
    and (v_product.promotion_starts_at is null or v_product.promotion_starts_at<=now())
    and (v_product.promotion_ends_at is null or v_product.promotion_ends_at>now());
  v_unit_price:=case when v_product.promotion_price is not null
    and (v_product.promotion_starts_at is null or v_product.promotion_starts_at<=now())
    and (v_product.promotion_ends_at is null or v_product.promotion_ends_at>now())
    then v_product.promotion_price else v_product.sale_price end;
  v_line:=round(v_unit_price*v_qty,2);
  if round(v_remaining_gross,2)=v_line then v_item_discount:=v_remaining_discount;
  else v_item_discount:=least(v_remaining_discount,round(v_discount*v_line/nullif(v_subtotal,0),2)); end if;
  v_line:=v_line-v_item_discount;
  v_remaining_discount:=v_remaining_discount-v_item_discount;
  v_remaining_gross:=v_remaining_gross-round(v_unit_price*v_qty,2);
  -- Repasse Eparts de 12% calculado sobre o preço promocional (ou preço normal quando não há promoção),
  -- já considerando eventual desconto manual concedido no PDV.
  v_item_discount:=round(v_line*0.12,2);
  insert into public.eparts_sale_items(company_id,sale_id,product_id,supplier_id,product_name,sku,quantity,unit_price,original_unit_price,is_promotional,line_total,eparts_commission_amount,supplier_amount)
  values(p_company_id,v_sale_id,v_product.id,v_product.supplier_id,v_product.name,v_product.sku,v_qty,v_unit_price,v_product.sale_price,v_is_promotional,v_line,
   v_item_discount,v_line-v_item_discount);
  v_commission:=v_commission+v_item_discount;
  v_supplier:=v_supplier+(v_line-v_item_discount);
 end loop;
 update public.eparts_sales set eparts_commission_amount=v_commission,supplier_amount=v_supplier
  where id=v_sale_id and company_id=p_company_id;

 for v_group in
  select (value->>'product_id')::uuid product_id,sum((value->>'quantity')::numeric) quantity
  from jsonb_array_elements(p_items) group by (value->>'product_id')::uuid
 loop
  select stock_quantity into v_before from public.eparts_products where id=v_group.product_id and company_id=p_company_id;
  update public.eparts_products set stock_quantity=stock_quantity-v_group.quantity,updated_at=now()
   where id=v_group.product_id and company_id=p_company_id;
  insert into public.eparts_stock_movements(company_id,product_id,sale_id,movement_type,quantity,stock_before,stock_after,note,created_by)
  values(p_company_id,v_group.product_id,v_sale_id,'sale',v_group.quantity,v_before,v_before-v_group.quantity,'Venda PDV',auth.uid());
 end loop;
 return v_sale_id;
end;
$$;
revoke all on function public.eparts_finalize_pos_sale(uuid,jsonb,text,text,numeric,text) from public,anon;
grant execute on function public.eparts_finalize_pos_sale(uuid,jsonb,text,text,numeric,text) to authenticated;
