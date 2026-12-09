-- Add optional references to internal service orders and supplier purchase orders.
alter table public.company_part_purchases
  add column if not exists internal_os_number text,
  add column if not exists supplier_order_number text;

-- Keep the original 9-argument RPC available for older clients.
-- New clients use this overload so purchase, financial debit and references
-- are persisted atomically in the same transaction.
create or replace function public.create_part_purchase_with_debit(
  p_purchase_id uuid,
  p_company_id uuid,
  p_brand text,
  p_part_description text,
  p_amount numeric,
  p_purchase_date date,
  p_supplier_name text,
  p_warranty_days integer,
  p_financial_account_id uuid,
  p_internal_os_number text,
  p_supplier_order_number text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_account public.company_financial_accounts%rowtype;
  v_existing uuid;
begin
  if auth.uid() is null or not public.has_company_role(p_company_id,array['owner','admin','manager']::text[]) then
    raise exception 'Acesso não autorizado para registrar compra de peças.';
  end if;
  if p_purchase_id is null then raise exception 'Identificador da compra inválido.'; end if;
  if nullif(trim(coalesce(p_brand,'')),'') is null
     or nullif(trim(coalesce(p_part_description,'')),'') is null
     or nullif(trim(coalesce(p_supplier_name,'')),'') is null then
    raise exception 'Preencha marca, descrição e fornecedor.';
  end if;
  if p_amount is null or p_amount<=0 or p_amount>999999999 then
    raise exception 'Informe um valor de compra válido.';
  end if;
  if p_purchase_date is null then raise exception 'Informe a data da compra.'; end if;
  if p_warranty_days not in (30,60,90) then raise exception 'Prazo de garantia inválido.'; end if;

  select id into v_existing from public.company_part_purchases
    where id=p_purchase_id and company_id=p_company_id;
  if found then return v_existing; end if;

  select * into v_account from public.company_financial_accounts
    where id=p_financial_account_id and company_id=p_company_id and is_active
    for update;
  if not found then raise exception 'Conta financeira não encontrada ou inativa.'; end if;

  insert into public.company_part_purchases(
    id,company_id,brand,part_description,amount,purchase_date,supplier_name,
    warranty_days,financial_account_id,internal_os_number,supplier_order_number,created_by
  ) values (
    p_purchase_id,p_company_id,trim(p_brand),trim(p_part_description),p_amount,
    p_purchase_date,trim(p_supplier_name),p_warranty_days,p_financial_account_id,
    nullif(trim(coalesce(p_internal_os_number,'')),''),
    nullif(trim(coalesce(p_supplier_order_number,'')),''),auth.uid()
  );

  insert into public.cash_transactions(
    company_id,branch_id,financial_account_id,part_purchase_id,direction,
    category,description,amount,payment_method,occurred_at
  ) values (
    p_company_id,v_account.branch_id,p_financial_account_id,p_purchase_id,'out',
    'Compra de peças',
    'Compra de peças: '||trim(p_brand)||' - '||trim(p_part_description)||' · Fornecedor: '||trim(p_supplier_name),
    p_amount,'other',(p_purchase_date::timestamp at time zone 'America/Sao_Paulo')
  );

  return p_purchase_id;
end;
$function$;

revoke all on function public.create_part_purchase_with_debit(uuid,uuid,text,text,numeric,date,text,integer,uuid,text,text) from public,anon;
grant execute on function public.create_part_purchase_with_debit(uuid,uuid,text,text,numeric,date,text,integer,uuid,text,text) to authenticated;

notify pgrst, 'reload schema';
