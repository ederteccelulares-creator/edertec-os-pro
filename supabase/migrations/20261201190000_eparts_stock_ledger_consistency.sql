-- Record stock ledger entries for catalog checkout, administrative orders and cancellations.
-- The functions keep their existing validation, company scoping, pricing and commission rules.
-- Existing execute grants are preserved by CREATE OR REPLACE FUNCTION.

CREATE OR REPLACE FUNCTION public.eparts_public_checkout(p_company_id uuid, p_items jsonb, p_customer_name text, p_customer_phone text, p_customer_email text DEFAULT NULL::text, p_customer_address jsonb DEFAULT '{}'::jsonb, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$;
declare
 v_sale_id uuid; v_customer_id uuid; v_item jsonb; v_product public.eparts_products%rowtype;
 v_group record; v_qty numeric(12,3); v_line numeric(12,2);
 v_subtotal numeric(12,2):=0; v_commission_total numeric(12,2):=0;
 v_supplier_total numeric(12,2):=0; v_phone text; v_before numeric(12,3);
begin
 if length(trim(coalesce(p_customer_name,'')))<2 then raise exception 'Informe seu nome completo.'; end if;
 v_phone:=regexp_replace(coalesce(p_customer_phone,''),'[^0-9]','','g');
 if length(v_phone)<10 or length(v_phone)>15 then raise exception 'Informe um telefone válido com DDD.'; end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>30 then
  raise exception 'O carrinho deve conter de 1 a 30 itens.';
 end if;
 if not exists(select 1 from public.companies c where c.id=p_company_id and c.status='active' and c.id='336c5941-6f23-418e-968e-730442650d98'::uuid) then
  raise exception 'Catálogo não encontrado ou indisponível.';
 end if;
 for v_item in select value from jsonb_array_elements(p_items) loop
  if jsonb_typeof(v_item)<>'object'
   or coalesce(v_item->>'product_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   or coalesce(v_item->>'quantity','') !~ '^[0-9]+([.][0-9]+)?$'
   or (v_item->>'quantity')::numeric<=0 then raise exception 'Produto ou quantidade inválida.'; end if;
 end loop;
 for v_group in
  select (value->>'product_id')::uuid product_id,sum((value->>'quantity')::numeric) total_quantity
  from jsonb_array_elements(p_items) group by (value->>'product_id')::uuid order by (value->>'product_id')::uuid
 loop
  select * into v_product from public.eparts_products
   where id=v_group.product_id and company_id=p_company_id and is_active and show_in_catalog for update;
  if not found then raise exception 'Um produto não está mais disponível.'; end if;
  if v_product.stock_quantity<v_group.total_quantity then raise exception 'Estoque insuficiente para: %.',v_product.name; end if;
 end loop;
 insert into public.eparts_customers(company_id,name,email,phone,address)
 values(p_company_id,trim(p_customer_name),nullif(trim(coalesce(p_customer_email,'')),''),v_phone,coalesce(p_customer_address,'{}'::jsonb))
 returning id into v_customer_id;
 for v_item in select value from jsonb_array_elements(p_items) loop
  v_qty:=(v_item->>'quantity')::numeric;
  select * into v_product from public.eparts_products where id=(v_item->>'product_id')::uuid and company_id=p_company_id;
  v_line:=round(v_product.sale_price*v_qty,2);
  v_subtotal:=v_subtotal+v_line;
  v_commission_total:=v_commission_total+round(v_line*0.12,2);
  v_supplier_total:=v_supplier_total+(v_line-round(v_line*0.12,2));
 end loop;
 insert into public.eparts_sales(company_id,customer_id,source,status,payment_status,subtotal,total_amount,
  eparts_commission_rate,eparts_commission_amount,supplier_amount,customer_name,customer_email,customer_phone,customer_address,notes)
 values(p_company_id,v_customer_id,'catalog','pending','pending',v_subtotal,v_subtotal,12.00,
  v_commission_total,v_supplier_total,trim(p_customer_name),nullif(trim(coalesce(p_customer_email,'')),''),v_phone,
  coalesce(p_customer_address,'{}'::jsonb),p_notes)
 returning id into v_sale_id;
 for v_item in select value from jsonb_array_elements(p_items) loop
  v_qty:=(v_item->>'quantity')::numeric;
  select * into v_product from public.eparts_products where id=(v_item->>'product_id')::uuid and company_id=p_company_id;
  v_line:=round(v_product.sale_price*v_qty,2);
  insert into public.eparts_sale_items(company_id,sale_id,product_id,supplier_id,product_name,sku,quantity,unit_price,line_total,eparts_commission_amount,supplier_amount)
  values(p_company_id,v_sale_id,v_product.id,v_product.supplier_id,v_product.name,v_product.sku,v_qty,v_product.sale_price,
   v_line,round(v_line*0.12,2),v_line-round(v_line*0.12,2));
 end loop;
 for v_group in
  select (value->>'product_id')::uuid product_id,sum((value->>'quantity')::numeric) total_quantity
  from jsonb_array_elements(p_items) group by (value->>'product_id')::uuid
 loop
  select stock_quantity into v_before from public.eparts_products
   where id=v_group.product_id and company_id=p_company_id for update;
  update public.eparts_products set stock_quantity=stock_quantity-v_group.total_quantity,updated_at=now()
  where id=v_group.product_id and company_id=p_company_id;
  insert into public.eparts_stock_movements(company_id,product_id,sale_id,movement_type,quantity,stock_before,stock_after,note,created_by)
  values(p_company_id,v_group.product_id,v_sale_id,'sale',v_group.total_quantity,v_before,
   v_before-v_group.total_quantity,'Pedido do catálogo online',null);
 end loop;
 return v_sale_id;
end;
$function$;


CREATE OR REPLACE FUNCTION public.eparts_create_sale(p_company_id uuid, p_items jsonb, p_customer_id uuid DEFAULT NULL::uuid, p_customer_name text DEFAULT NULL::text, p_customer_email text DEFAULT NULL::text, p_customer_phone text DEFAULT NULL::text, p_customer_address jsonb DEFAULT '{}'::jsonb, p_payment_method text DEFAULT NULL::text, p_shipping_amount numeric DEFAULT 0, p_discount numeric DEFAULT 0, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$;
declare
  v_sale_id uuid;
  v_item jsonb;
  v_product public.eparts_products%rowtype;
  v_supplier_id uuid;
  v_brand_supplier_count integer;
  v_qty numeric(12,3);
  v_line_total numeric(12,2);
  v_commission numeric(12,2);
  v_subtotal numeric(12,2) := 0;
  v_commission_total numeric(12,2) := 0;
  v_supplier_total numeric(12,2) := 0;
  v_shipping numeric(12,2) := coalesce(p_shipping_amount,0);
  v_discount numeric(12,2) := coalesce(p_discount,0);
  v_total numeric(12,2);
  v_before numeric(12,3);
  v_group record;
begin
  if auth.uid() is null then raise exception 'Autenticação necessária.'; end if;
  if not exists (
    select 1 from public.company_members m
    where m.company_id=p_company_id and m.user_id=auth.uid()
      and m.is_active=true and m.role in ('owner','admin','manager')
  ) then raise exception 'Sem permissão para criar pedidos nesta empresa.'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items)=0 then
    raise exception 'O pedido precisa conter pelo menos um produto.';
  end if;
  if v_shipping<0 or v_discount<0 then raise exception 'Frete e desconto não podem ser negativos.'; end if;

  -- Validate all lines, then lock each distinct product in stable order and
  -- compare stock with the aggregate cart quantity to prevent overselling
  -- when the same product appears more than once in the request.
  for v_item in select value from jsonb_array_elements(p_items)
  loop
    if jsonb_typeof(v_item)<>'object'
      or coalesce(v_item->>'product_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}  loop
    if coalesce(v_item->>'product_id','')='' then raise exception 'Produto inválido no pedido.'; end if;
    v_qty := (v_item->>'quantity')::numeric;
    if v_qty<=0 then raise exception 'Quantidade deve ser maior que zero.'; end if;
    select * into v_product from public.eparts_products
    where id=(v_item->>'product_id')::uuid and company_id=p_company_id for update;
    if not found or not v_product.is_active then raise exception 'Produto não encontrado ou inativo.'; end if;
    if v_product.stock_quantity < v_qty then raise exception 'Estoque insuficiente para o produto: %.',v_product.name; end if;

    v_supplier_id := v_product.supplier_id;
    if v_supplier_id is null and v_product.brand_id is not null then
      select count(*), (array_agg(sb.supplier_id order by sb.supplier_id))[1] into v_brand_supplier_count, v_supplier_id
      from public.eparts_supplier_brands sb
      where sb.company_id=p_company_id and sb.brand_id=v_product.brand_id;
      if v_brand_supplier_count>1 then
        raise exception 'A marca do produto % está vinculada a mais de um fornecedor. Ajuste o vínculo antes de vender.',v_product.name;
      end if;
    end if;

    v_line_total := round(v_product.sale_price*v_qty,2);
    v_commission := round(v_line_total*0.12,2);
    v_subtotal := v_subtotal+v_line_total;
    v_commission_total := v_commission_total+v_commission;
    v_supplier_total := v_supplier_total+(v_line_total-v_commission);
  end loop;

  v_total := v_subtotal-v_discount+v_shipping;
  if v_discount>v_subtotal or v_total<0 then raise exception 'Desconto maior que o subtotal.'; end if;

  insert into public.eparts_sales(
    company_id,customer_id,source,status,payment_status,payment_method,
    subtotal,discount,shipping_amount,total_amount,eparts_commission_rate,
    eparts_commission_amount,supplier_amount,customer_name,customer_email,
    customer_phone,customer_address,notes
  ) values (
    p_company_id,p_customer_id,'admin','confirmed','pending',p_payment_method,
    v_subtotal,v_discount,v_shipping,v_total,12.00,v_commission_total,
    v_supplier_total,p_customer_name,p_customer_email,p_customer_phone,
    coalesce(p_customer_address,'{}'::jsonb),p_notes
  ) returning id into v_sale_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'quantity')::numeric;
    select * into v_product from public.eparts_products
    where id=(v_item->>'product_id')::uuid and company_id=p_company_id for update;
    v_supplier_id := v_product.supplier_id;
    if v_supplier_id is null and v_product.brand_id is not null then
      select count(*), min(sb.supplier_id) into v_brand_supplier_count, v_supplier_id
      from public.eparts_supplier_brands sb
      where sb.company_id=p_company_id and sb.brand_id=v_product.brand_id;
      if v_brand_supplier_count>1 then
        raise exception 'A marca do produto % está vinculada a mais de um fornecedor. Ajuste o vínculo antes de vender.',v_product.name;
      end if;
    end if;
    v_line_total := round(v_product.sale_price*v_qty,2);
    v_commission := round(v_line_total*0.12,2);
    insert into public.eparts_sale_items(
      company_id,sale_id,product_id,supplier_id,product_name,sku,
      quantity,unit_price,line_total,eparts_commission_amount,supplier_amount
    ) values (
      p_company_id,v_sale_id,v_product.id,v_supplier_id,v_product.name,
      v_product.sku,v_qty,v_product.sale_price,v_line_total,v_commission,
      v_line_total-v_commission
    );
    v_before := v_product.stock_quantity;
    update public.eparts_products set stock_quantity=stock_quantity-v_qty,updated_at=now()
    where id=v_product.id and company_id=p_company_id;
    insert into public.eparts_stock_movements(company_id,product_id,sale_id,movement_type,quantity,stock_before,stock_after,note,created_by)
    values(p_company_id,v_product.id,v_sale_id,'sale',v_qty,v_before,v_before-v_qty,
      'Pedido administrativo',auth.uid());
  end loop;
  return v_sale_id;
end;
$function$;



      or coalesce(v_item->>'quantity','') !~ '^[0-9]+([.][0-9]+)?  loop
    if coalesce(v_item->>'product_id','')='' then raise exception 'Produto inválido no pedido.'; end if;
    v_qty := (v_item->>'quantity')::numeric;
    if v_qty<=0 then raise exception 'Quantidade deve ser maior que zero.'; end if;
    select * into v_product from public.eparts_products
    where id=(v_item->>'product_id')::uuid and company_id=p_company_id for update;
    if not found or not v_product.is_active then raise exception 'Produto não encontrado ou inativo.'; end if;
    if v_product.stock_quantity < v_qty then raise exception 'Estoque insuficiente para o produto: %.',v_product.name; end if;

    v_supplier_id := v_product.supplier_id;
    if v_supplier_id is null and v_product.brand_id is not null then
      select count(*), (array_agg(sb.supplier_id order by sb.supplier_id))[1] into v_brand_supplier_count, v_supplier_id
      from public.eparts_supplier_brands sb
      where sb.company_id=p_company_id and sb.brand_id=v_product.brand_id;
      if v_brand_supplier_count>1 then
        raise exception 'A marca do produto % está vinculada a mais de um fornecedor. Ajuste o vínculo antes de vender.',v_product.name;
      end if;
    end if;

    v_line_total := round(v_product.sale_price*v_qty,2);
    v_commission := round(v_line_total*0.12,2);
    v_subtotal := v_subtotal+v_line_total;
    v_commission_total := v_commission_total+v_commission;
    v_supplier_total := v_supplier_total+(v_line_total-v_commission);
  end loop;

  v_total := v_subtotal-v_discount+v_shipping;
  if v_discount>v_subtotal or v_total<0 then raise exception 'Desconto maior que o subtotal.'; end if;

  insert into public.eparts_sales(
    company_id,customer_id,source,status,payment_status,payment_method,
    subtotal,discount,shipping_amount,total_amount,eparts_commission_rate,
    eparts_commission_amount,supplier_amount,customer_name,customer_email,
    customer_phone,customer_address,notes
  ) values (
    p_company_id,p_customer_id,'admin','confirmed','pending',p_payment_method,
    v_subtotal,v_discount,v_shipping,v_total,12.00,v_commission_total,
    v_supplier_total,p_customer_name,p_customer_email,p_customer_phone,
    coalesce(p_customer_address,'{}'::jsonb),p_notes
  ) returning id into v_sale_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'quantity')::numeric;
    select * into v_product from public.eparts_products
    where id=(v_item->>'product_id')::uuid and company_id=p_company_id for update;
    v_supplier_id := v_product.supplier_id;
    if v_supplier_id is null and v_product.brand_id is not null then
      select count(*), min(sb.supplier_id) into v_brand_supplier_count, v_supplier_id
      from public.eparts_supplier_brands sb
      where sb.company_id=p_company_id and sb.brand_id=v_product.brand_id;
      if v_brand_supplier_count>1 then
        raise exception 'A marca do produto % está vinculada a mais de um fornecedor. Ajuste o vínculo antes de vender.',v_product.name;
      end if;
    end if;
    v_line_total := round(v_product.sale_price*v_qty,2);
    v_commission := round(v_line_total*0.12,2);
    insert into public.eparts_sale_items(
      company_id,sale_id,product_id,supplier_id,product_name,sku,
      quantity,unit_price,line_total,eparts_commission_amount,supplier_amount
    ) values (
      p_company_id,v_sale_id,v_product.id,v_supplier_id,v_product.name,
      v_product.sku,v_qty,v_product.sale_price,v_line_total,v_commission,
      v_line_total-v_commission
    );
    v_before := v_product.stock_quantity;
    update public.eparts_products set stock_quantity=stock_quantity-v_qty,updated_at=now()
    where id=v_product.id and company_id=p_company_id;
    insert into public.eparts_stock_movements(company_id,product_id,sale_id,movement_type,quantity,stock_before,stock_after,note,created_by)
    values(p_company_id,v_product.id,v_sale_id,'sale',v_qty,v_before,v_before-v_qty,
      'Pedido administrativo',auth.uid());
  end loop;
  return v_sale_id;
end;
$function$;



      or (v_item->>'quantity')::numeric<=0 then
      raise exception 'Produto ou quantidade inválida no pedido.';
    end if;
  end loop;

  for v_group in
    select (value->>'product_id')::uuid product_id,
           sum((value->>'quantity')::numeric) total_quantity
    from jsonb_array_elements(p_items)
    group by (value->>'product_id')::uuid
    order by (value->>'product_id')::uuid
  loop
    select * into v_product from public.eparts_products
    where id=v_group.product_id and company_id=p_company_id for update;
    if not found or not v_product.is_active then
      raise exception 'Produto não encontrado ou inativo.';
    end if;
    if v_product.stock_quantity < v_group.total_quantity then
      raise exception 'Estoque insuficiente para o produto: %.',v_product.name;
    end if;
  end loop;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    if coalesce(v_item->>'product_id','')='' then raise exception 'Produto inválido no pedido.'; end if;
    v_qty := (v_item->>'quantity')::numeric;
    if v_qty<=0 then raise exception 'Quantidade deve ser maior que zero.'; end if;
    select * into v_product from public.eparts_products
    where id=(v_item->>'product_id')::uuid and company_id=p_company_id for update;
    if not found or not v_product.is_active then raise exception 'Produto não encontrado ou inativo.'; end if;
    if v_product.stock_quantity < v_qty then raise exception 'Estoque insuficiente para o produto: %.',v_product.name; end if;

    v_supplier_id := v_product.supplier_id;
    if v_supplier_id is null and v_product.brand_id is not null then
      select count(*), (array_agg(sb.supplier_id order by sb.supplier_id))[1] into v_brand_supplier_count, v_supplier_id
      from public.eparts_supplier_brands sb
      where sb.company_id=p_company_id and sb.brand_id=v_product.brand_id;
      if v_brand_supplier_count>1 then
        raise exception 'A marca do produto % está vinculada a mais de um fornecedor. Ajuste o vínculo antes de vender.',v_product.name;
      end if;
    end if;

    v_line_total := round(v_product.sale_price*v_qty,2);
    v_commission := round(v_line_total*0.12,2);
    v_subtotal := v_subtotal+v_line_total;
    v_commission_total := v_commission_total+v_commission;
    v_supplier_total := v_supplier_total+(v_line_total-v_commission);
  end loop;

  v_total := v_subtotal-v_discount+v_shipping;
  if v_discount>v_subtotal or v_total<0 then raise exception 'Desconto maior que o subtotal.'; end if;

  insert into public.eparts_sales(
    company_id,customer_id,source,status,payment_status,payment_method,
    subtotal,discount,shipping_amount,total_amount,eparts_commission_rate,
    eparts_commission_amount,supplier_amount,customer_name,customer_email,
    customer_phone,customer_address,notes
  ) values (
    p_company_id,p_customer_id,'admin','confirmed','pending',p_payment_method,
    v_subtotal,v_discount,v_shipping,v_total,12.00,v_commission_total,
    v_supplier_total,p_customer_name,p_customer_email,p_customer_phone,
    coalesce(p_customer_address,'{}'::jsonb),p_notes
  ) returning id into v_sale_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'quantity')::numeric;
    select * into v_product from public.eparts_products
    where id=(v_item->>'product_id')::uuid and company_id=p_company_id for update;
    v_supplier_id := v_product.supplier_id;
    if v_supplier_id is null and v_product.brand_id is not null then
      select count(*), min(sb.supplier_id) into v_brand_supplier_count, v_supplier_id
      from public.eparts_supplier_brands sb
      where sb.company_id=p_company_id and sb.brand_id=v_product.brand_id;
      if v_brand_supplier_count>1 then
        raise exception 'A marca do produto % está vinculada a mais de um fornecedor. Ajuste o vínculo antes de vender.',v_product.name;
      end if;
    end if;
    v_line_total := round(v_product.sale_price*v_qty,2);
    v_commission := round(v_line_total*0.12,2);
    insert into public.eparts_sale_items(
      company_id,sale_id,product_id,supplier_id,product_name,sku,
      quantity,unit_price,line_total,eparts_commission_amount,supplier_amount
    ) values (
      p_company_id,v_sale_id,v_product.id,v_supplier_id,v_product.name,
      v_product.sku,v_qty,v_product.sale_price,v_line_total,v_commission,
      v_line_total-v_commission
    );
    v_before := v_product.stock_quantity;
    update public.eparts_products set stock_quantity=stock_quantity-v_qty,updated_at=now()
    where id=v_product.id and company_id=p_company_id;
    insert into public.eparts_stock_movements(company_id,product_id,sale_id,movement_type,quantity,stock_before,stock_after,note,created_by)
    values(p_company_id,v_product.id,v_sale_id,'sale',v_qty,v_before,v_before-v_qty,
      'Pedido administrativo',auth.uid());
  end loop;
  return v_sale_id;
end;
$function$;


CREATE OR REPLACE FUNCTION public.eparts_update_sale(p_company_id uuid, p_sale_id uuid, p_status text, p_payment_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$;
declare v_sale public.eparts_sales%rowtype; v_group record; v_before numeric(12,3);
begin
 if auth.uid() is null or not exists(
  select 1 from public.company_members m where m.company_id=p_company_id
   and m.user_id=auth.uid() and m.is_active=true and m.role in('owner','admin','manager')
 ) then raise exception 'Sem permissão para gerenciar pedidos.'; end if;
 if p_status is null or p_payment_status is null
  or p_status not in('pending','confirmed','processing','shipped','delivered','cancelled')
  or p_payment_status not in('pending','paid','partially_paid','refunded') then
  raise exception 'Status de pedido ou pagamento inválido.';
 end if;
 select * into v_sale from public.eparts_sales
  where id=p_sale_id and company_id=p_company_id for update;
 if not found then raise exception 'Pedido não encontrado.'; end if;
 if v_sale.status='cancelled' then
  if p_status<>'cancelled' then
   raise exception 'Um pedido cancelado não pode ser reativado.';
  end if;
  if p_payment_status<>v_sale.payment_status then
   raise exception 'O pagamento de um pedido cancelado não pode ser alterado.';
  end if;
 end if;
 if p_status='cancelled' then
  if v_sale.payment_status in('paid','partially_paid') and p_payment_status<>'refunded' then
   raise exception 'Estorne o pagamento antes de cancelar o pedido.';
  end if;
  if v_sale.payment_status in('pending','refunded') and p_payment_status<>v_sale.payment_status then
   raise exception 'O status de pagamento informado não é válido para este cancelamento.';
  end if;
 end if;
 if p_status='cancelled' and v_sale.status<>'cancelled' and v_sale.stock_restored_at is null then
  for v_group in
   select product_id,sum(quantity) quantity from public.eparts_sale_items
    where sale_id=p_sale_id and company_id=p_company_id group by product_id order by product_id
  loop
   select stock_quantity into v_before from public.eparts_products
    where id=v_group.product_id and company_id=p_company_id for update;
   if not found then raise exception 'Produto do pedido não foi encontrado para estorno.'; end if;
   update public.eparts_products set stock_quantity=stock_quantity+v_group.quantity,updated_at=now()
    where id=v_group.product_id and company_id=p_company_id;
   insert into public.eparts_stock_movements(company_id,product_id,sale_id,movement_type,quantity,stock_before,stock_after,note,created_by)
   values(p_company_id,v_group.product_id,p_sale_id,'sale_reversal',v_group.quantity,v_before,
    v_before+v_group.quantity,'Estorno de pedido',auth.uid());
  end loop;
  update public.eparts_sales set stock_restored_at=now() where id=p_sale_id and company_id=p_company_id;
 end if;
 update public.eparts_sales set status=p_status,payment_status=p_payment_status,updated_at=now()
  where id=p_sale_id and company_id=p_company_id;
 if v_sale.status is distinct from p_status or v_sale.payment_status is distinct from p_payment_status then
  insert into public.eparts_sale_events(company_id,sale_id,actor_user_id,old_status,new_status,old_payment_status,new_payment_status)
  values(p_company_id,p_sale_id,auth.uid(),v_sale.status,p_status,v_sale.payment_status,p_payment_status);
 end if;
end;
$function$;

