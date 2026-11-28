-- POS credit sales: one customer, one due date, no installments.
alter table public.company_pos_sales
 add column if not exists customer_id uuid,
 add column if not exists due_date date;
do $$
begin
 if not exists(select 1 from pg_constraint where conname='company_pos_sales_customer_company_fk') then
  alter table public.company_pos_sales add constraint company_pos_sales_customer_company_fk
   foreign key(customer_id,company_id) references public.customers(id,company_id);
 end if;
end $$;
alter table public.company_pos_sales drop constraint if exists company_pos_sales_payment_method_check;
alter table public.company_pos_sales add constraint company_pos_sales_payment_method_check
 check(payment_method in ('pix','cash','debit_card','credit_card','bank_transfer','boleto','other','on_credit'));
alter table public.company_financial_entries add column if not exists source_pos_sale_id uuid;
create unique index if not exists company_financial_entries_one_pos_sale
 on public.company_financial_entries(source_pos_sale_id) where source_pos_sale_id is not null;

drop function if exists public.finalize_company_pos_sale(uuid,uuid,jsonb,numeric,numeric,numeric,text,uuid,uuid,text,numeric);
create or replace function public.finalize_company_pos_sale(
 p_company_id uuid,p_branch_id uuid,p_items jsonb,p_subtotal numeric,p_discount numeric,p_amount numeric,p_payment_method text,
 p_financial_account_id uuid default null,p_idempotency_key uuid default null,p_description text default null,p_amount_received numeric default 0,
 p_customer_id uuid default null,p_due_date date default null
) returns uuid language plpgsql security definer set search_path=''
as $$
declare
 v_session_id uuid; v_account public.company_financial_accounts%rowtype; v_item record;
 v_stock numeric; v_tx uuid; v_sale uuid; v_existing uuid; v_lines integer; v_distinct integer;
 v_change numeric; v_customer_name text;
begin
 if auth.uid() is null or not public.has_company_role(p_company_id,array['owner','admin','manager','attendant']) then raise exception 'Acesso não autorizado para finalizar venda.'; end if;
 if p_idempotency_key is null then raise exception 'Chave de segurança da venda ausente.'; end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>100 then raise exception 'Carrinho vazio ou com quantidade inválida de itens.'; end if;
 if p_subtotal is null or p_subtotal<=0 or p_discount is null or p_discount<0 or p_discount>p_subtotal or p_amount is null or p_amount<=0 or round(p_subtotal-p_discount,2)<>round(p_amount,2) then raise exception 'Valores da venda inválidos.'; end if;
 if p_payment_method not in ('pix','cash','debit_card','credit_card','bank_transfer','boleto','other','on_credit') then raise exception 'Forma de pagamento inválida.'; end if;
 if p_payment_method='on_credit' then
  if p_customer_id is null then raise exception 'Selecione o cliente para a venda a prazo.'; end if;
  if p_due_date is null or p_due_date<current_date then raise exception 'Informe uma data de vencimento válida.'; end if;
  select name into v_customer_name from public.customers where id=p_customer_id and company_id=p_company_id;
  if v_customer_name is null then raise exception 'Cliente não encontrado nesta empresa.'; end if;
 elsif p_customer_id is not null or p_due_date is not null then
  raise exception 'Cliente e vencimento só podem ser informados para vendas a prazo.';
 end if;
 if p_amount_received is null or p_amount_received<0 or (p_payment_method='cash' and p_amount_received<p_amount) then raise exception 'Valor recebido inválido ou insuficiente.'; end if;
 if p_payment_method='on_credit' and p_amount_received<>0 then raise exception 'Venda a prazo não pode registrar valor recebido no fechamento.'; end if;
 v_change:=case when p_payment_method='cash' then greatest(0,p_amount_received-p_amount) else 0 end;
 if p_branch_id is not null and not exists(select 1 from public.branches where id=p_branch_id and company_id=p_company_id and is_active) then raise exception 'Filial inválida ou inativa.'; end if;
 if p_financial_account_id is not null and p_payment_method<>'on_credit' then
  select * into v_account from public.company_financial_accounts where id=p_financial_account_id and company_id=p_company_id and is_active;
  if not found then raise exception 'Conta financeira não encontrada ou inativa.'; end if;
  if v_account.branch_id is not null and v_account.branch_id is distinct from p_branch_id then raise exception 'A conta selecionada pertence a outra filial.'; end if;
  if p_branch_id is null and v_account.branch_id is not null then raise exception 'Selecione a filial vinculada à conta.'; end if;
 end if;
 select count(*),count(distinct x.product_id) into v_lines,v_distinct from jsonb_to_recordset(p_items) as x(product_id uuid,quantity numeric);
 if v_lines=0 or v_lines<>v_distinct then raise exception 'Itens inválidos ou produtos repetidos no carrinho.'; end if;
 select id into v_session_id from public.cash_sessions where company_id=p_company_id and status='open' and branch_id is not distinct from p_branch_id order by opened_at desc limit 1 for update;
 if v_session_id is null then raise exception 'Abra o caixa desta filial antes de finalizar a venda.'; end if;
 begin
  select id into v_existing from public.company_pos_sales where company_id=p_company_id and idempotency_key=p_idempotency_key;
  if v_existing is not null then return v_existing; end if;
  for v_item in select x.product_id,x.quantity from jsonb_to_recordset(p_items) as x(product_id uuid,quantity numeric) order by x.product_id loop
   if v_item.product_id is null or v_item.quantity is null or v_item.quantity<=0 or v_item.quantity>999999 then raise exception 'Produto ou quantidade inválida.'; end if;
   select stock_quantity into v_stock from public.products where id=v_item.product_id and company_id=p_company_id and is_active for update;
   if not found then raise exception 'Produto não encontrado ou inativo.'; end if;
   if v_stock<v_item.quantity then raise exception 'Estoque insuficiente para um ou mais produtos.'; end if;
  end loop;
  insert into public.company_pos_sales(company_id,branch_id,idempotency_key,cash_session_id,created_by,subtotal,discount,total,amount_received,change_amount,payment_method,financial_account_id,description,customer_id,due_date)
  values(p_company_id,p_branch_id,p_idempotency_key,v_session_id,auth.uid(),p_subtotal,p_discount,p_amount,case when p_payment_method='cash' then p_amount_received when p_payment_method='on_credit' then 0 else p_amount end,v_change,p_payment_method,case when p_payment_method='on_credit' then null else p_financial_account_id end,nullif(trim(p_description),''),case when p_payment_method='on_credit' then p_customer_id else null end,case when p_payment_method='on_credit' then p_due_date else null end)
  returning id into v_sale;
  for v_item in select x.product_id,x.quantity from jsonb_to_recordset(p_items) as x(product_id uuid,quantity numeric) order by x.product_id loop
   insert into public.company_pos_sale_items(company_id,sale_id,product_id,product_name,sku,quantity,unit_price,unit_cost,line_total)
   select p_company_id,v_sale,p.id,p.name,p.sku,v_item.quantity,p.sale_price,p.cost_price,round(v_item.quantity*p.sale_price,2) from public.products p where p.id=v_item.product_id and p.company_id=p_company_id;
   insert into public.stock_movements(company_id,branch_id,product_id,movement_type,quantity,unit_cost,reason)
   select p_company_id,p_branch_id,p.id,'out',v_item.quantity,p.cost_price,'Venda PDV · '||coalesce(nullif(trim(p_description),''),'Venda registrada no PDV') from public.products p where p.id=v_item.product_id and p.company_id=p_company_id;
   update public.products set stock_quantity=stock_quantity-v_item.quantity,updated_at=now() where id=v_item.product_id and company_id=p_company_id;
  end loop;
  if p_payment_method='on_credit' then
   insert into public.company_financial_entries(company_id,branch_id,entry_type,category,description,counterparty,amount,due_date,status,notes,customer_id,source_pos_sale_id)
   values(p_company_id,p_branch_id,'receivable','Venda PDV','Venda PDV #'||(select sale_number from public.company_pos_sales where id=v_sale),v_customer_name,p_amount,p_due_date,'open','Venda a prazo em parcela única',p_customer_id,v_sale);
  else
   insert into public.cash_transactions(company_id,branch_id,cash_session_id,financial_account_id,pos_sale_key,direction,category,description,amount,payment_method,occurred_at)
   values(p_company_id,p_branch_id,v_session_id,p_financial_account_id,p_idempotency_key,'in','Venda PDV',coalesce(nullif(trim(p_description),''),'Venda PDV'),p_amount,p_payment_method,now()) returning id into v_tx;
   update public.company_pos_sales set cash_transaction_id=v_tx where id=v_sale and company_id=p_company_id;
  end if;
  return v_sale;
 exception when unique_violation then
  select id into v_existing from public.company_pos_sales where company_id=p_company_id and idempotency_key=p_idempotency_key;
  if v_existing is not null then return v_existing; end if;
  raise;
 end;
end;
$$;
revoke all on function public.finalize_company_pos_sale(uuid,uuid,jsonb,numeric,numeric,numeric,text,uuid,uuid,text,numeric,uuid,date) from public,anon;
grant execute on function public.finalize_company_pos_sale(uuid,uuid,jsonb,numeric,numeric,numeric,text,uuid,uuid,text,numeric,uuid,date) to authenticated;

create or replace function public.cancel_company_pos_sale(p_company_id uuid,p_sale_id uuid,p_reason text,p_idempotency_key uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
 v_sale public.company_pos_sales%rowtype; v_session public.cash_sessions%rowtype;
 v_item record; v_reversal uuid; v_reason text;
begin
 if auth.uid() is null or not public.has_company_role(p_company_id,array['owner','admin','manager']) then raise exception 'Somente proprietário, administrador ou gerente pode cancelar vendas.'; end if;
 v_reason:=nullif(trim(coalesce(p_reason,'')),'');
 if v_reason is null or length(v_reason)<5 or length(v_reason)>500 then raise exception 'Informe o motivo do cancelamento (de 5 a 500 caracteres).'; end if;
 if p_idempotency_key is null then raise exception 'Chave de segurança do cancelamento ausente.'; end if;
 select * into v_sale from public.company_pos_sales where id=p_sale_id and company_id=p_company_id for update;
 if not found then raise exception 'Venda não encontrada nesta empresa.'; end if;
 if v_sale.status='cancelled' then
  if v_sale.cancel_idempotency_key=p_idempotency_key then return v_sale.reversal_transaction_id; end if;
  raise exception 'Esta venda já foi cancelada.';
 end if;
 if v_sale.status<>'completed' then raise exception 'Somente vendas concluídas podem ser canceladas.'; end if;
 select * into v_session from public.cash_sessions where id=v_sale.cash_session_id and company_id=p_company_id for update;
 if not found or v_session.status<>'open' then raise exception 'O caixa original já foi fechado. Para proteger o fechamento, esta venda não pode ser cancelada por aqui. Faça um ajuste financeiro autorizado.'; end if;
 if v_sale.payment_method<>'on_credit' and v_sale.cash_transaction_id is null then raise exception 'Venda sem lançamento financeiro original. Solicite conferência administrativa.'; end if;
 for v_item in select product_id,quantity,unit_cost from public.company_pos_sale_items where sale_id=p_sale_id and company_id=p_company_id order by product_id loop
  perform 1 from public.products where id=v_item.product_id and company_id=p_company_id for update;
  if not found then raise exception 'Um produto desta venda não existe mais. Cancelamento interrompido.'; end if;
  update public.products set stock_quantity=stock_quantity+v_item.quantity,updated_at=now() where id=v_item.product_id and company_id=p_company_id;
  insert into public.stock_movements(company_id,branch_id,product_id,movement_type,quantity,unit_cost,reason)
  values(p_company_id,v_sale.branch_id,v_item.product_id,'in',v_item.quantity,v_item.unit_cost,'Estorno da venda PDV #'||v_sale.sale_number||' · '||v_reason);
 end loop;
 if v_sale.payment_method='on_credit' then
  update public.company_financial_entries set status='cancelled',updated_at=now(),notes=concat_ws(E'\n',nullif(notes,''),'Venda PDV cancelada: '||v_reason)
  where company_id=p_company_id and source_pos_sale_id=p_sale_id and status='open';
 else
  insert into public.cash_transactions(company_id,branch_id,cash_session_id,financial_account_id,pos_sale_reversal_key,direction,category,description,amount,payment_method,occurred_at)
  values(p_company_id,v_sale.branch_id,v_sale.cash_session_id,v_sale.financial_account_id,p_idempotency_key,'out','Estorno venda PDV','Cancelamento da venda #'||v_sale.sale_number||' · '||v_reason,v_sale.total,v_sale.payment_method,now())
  returning id into v_reversal;
 end if;
 update public.company_pos_sales set status='cancelled',cancelled_at=now(),cancelled_by=auth.uid(),cancellation_reason=v_reason,cancel_idempotency_key=p_idempotency_key,reversal_transaction_id=v_reversal
 where id=p_sale_id and company_id=p_company_id;
 return v_reversal;
end;
$$;
revoke all on function public.cancel_company_pos_sale(uuid,uuid,text,uuid) from public,anon;
grant execute on function public.cancel_company_pos_sale(uuid,uuid,text,uuid) to authenticated;
notify pgrst,'reload schema';
