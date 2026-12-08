create or replace function public.update_part_purchase_with_debit(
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
  v_purchase public.company_part_purchases%rowtype;
  v_account public.company_financial_accounts%rowtype;
begin
  if auth.uid() is null or not public.has_company_role(p_company_id,array['owner','admin','manager']::text[]) then
    raise exception 'Acesso não autorizado para editar compra de peças.';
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

  select * into v_purchase from public.company_part_purchases
    where id=p_purchase_id and company_id=p_company_id for update;
  if not found then raise exception 'Compra de peças não encontrada.'; end if;

  select * into v_account from public.company_financial_accounts
    where id=p_financial_account_id and company_id=p_company_id and is_active
    for update;
  if not found then raise exception 'Conta financeira não encontrada ou inativa.'; end if;

  update public.company_part_purchases set
    brand=trim(p_brand),
    part_description=trim(p_part_description),
    amount=p_amount,
    purchase_date=p_purchase_date,
    supplier_name=trim(p_supplier_name),
    warranty_days=p_warranty_days,
    financial_account_id=p_financial_account_id,
    internal_os_number=nullif(trim(coalesce(p_internal_os_number,'')),''),
    supplier_order_number=nullif(trim(coalesce(p_supplier_order_number,'')),'')
  where id=p_purchase_id and company_id=p_company_id;

  update public.cash_transactions set
    branch_id=v_account.branch_id,
    financial_account_id=p_financial_account_id,
    amount=p_amount,
    occurred_at=(p_purchase_date::timestamp at time zone 'America/Sao_Paulo'),
    description='Compra de peças: '||trim(p_brand)||' - '||trim(p_part_description)||' · Fornecedor: '||trim(p_supplier_name)
  where company_id=p_company_id and part_purchase_id=p_purchase_id and direction='out';

  if not found then
    raise exception 'Lançamento financeiro vinculado à compra não foi encontrado. Nenhuma alteração foi concluída.';
  end if;

  return p_purchase_id;
end;
$function$;

revoke all on function public.update_part_purchase_with_debit(uuid,uuid,text,text,numeric,date,text,integer,uuid,text,text) from public,anon;
grant execute on function public.update_part_purchase_with_debit(uuid,uuid,text,text,numeric,date,text,integer,uuid,text,text) to authenticated;
notify pgrst, 'reload schema';
