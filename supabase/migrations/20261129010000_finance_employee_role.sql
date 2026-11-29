-- Perfil Financeiro: acesso restrito aos módulos e dados financeiros da própria empresa.
alter table public.company_members drop constraint if exists company_members_role_check;
alter table public.company_members add constraint company_members_role_check
  check (role = any (array['owner','admin','manager','technician','attendant','finance']::text[]));

create or replace function public.is_company_operational_member(target_company_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.is_company_member(target_company_id)
    and exists (
      select 1 from public.company_members cm
      where cm.company_id = target_company_id
        and cm.user_id = (select auth.uid())
        and cm.is_active = true
        and cm.role <> 'finance'
    );
$$;

-- Funcionários Financeiro não podem consultar cadastros ou dados operacionais.
drop policy if exists "Active members read customers" on public.customers;
create policy "Active operational members read customers" on public.customers
for select using (public.is_company_operational_member(company_id));

drop policy if exists "active members read employees" on public.employees;
create policy "active operational members read employees" on public.employees
for select using (public.is_company_operational_member(company_id));

drop policy if exists "active members read products" on public.products;
create policy "active operational members read products" on public.products
for select using (public.is_company_operational_member(company_id));

drop policy if exists "Active members read service catalog" on public.service_catalog;
create policy "Active operational members read service catalog" on public.service_catalog
for select using (public.is_company_operational_member(company_id));

drop policy if exists "Active members read order items" on public.service_order_items;
create policy "Active operational members read order items" on public.service_order_items
for select using (public.is_company_operational_member(company_id));

drop policy if exists "Active members create service orders" on public.service_orders;
create policy "Active operational members create service orders" on public.service_orders
for insert with check (public.is_company_operational_member(company_id));

drop policy if exists "Active members read service orders" on public.service_orders;
create policy "Active operational members read service orders" on public.service_orders
for select using (public.is_company_operational_member(company_id));

drop policy if exists "Active members update service orders" on public.service_orders;
create policy "Active operational members update service orders" on public.service_orders
for update using (public.is_company_operational_member(company_id))
with check (public.is_company_operational_member(company_id));

drop policy if exists company_pos_sales_read on public.company_pos_sales;
drop policy if exists "management or own POS sales read" on public.company_pos_sales;
create policy "management or own operational POS sales read" on public.company_pos_sales
for select using (
  public.has_company_role(company_id, array['owner','admin','manager']::text[])
  or (public.is_company_operational_member(company_id) and created_by = (select auth.uid()))
);

drop policy if exists company_pos_sale_items_read on public.company_pos_sale_items;
drop policy if exists "management or own POS sale items read" on public.company_pos_sale_items;
create policy "management or own operational POS sale items read" on public.company_pos_sale_items
for select using (
  public.has_company_role(company_id, array['owner','admin','manager']::text[])
  or (public.is_company_operational_member(company_id) and exists (
    select 1 from public.company_pos_sales s
    where s.id = company_pos_sale_items.sale_id
      and s.company_id = company_pos_sale_items.company_id
      and s.created_by = (select auth.uid())
  ))
);

drop policy if exists "company members create own support tickets" on public.support_tickets;
create policy "operational members create own support tickets" on public.support_tickets
for insert with check (
  created_by = (select auth.uid()) and public.is_company_operational_member(company_id)
);
drop policy if exists "company members read own support tickets" on public.support_tickets;
create policy "operational members read own support tickets" on public.support_tickets
for select using (public.is_company_operational_member(company_id));

drop policy if exists "company members create support messages" on public.support_ticket_messages;
create policy "operational members create support messages" on public.support_ticket_messages
for insert with check (
  author_id = (select auth.uid()) and is_internal = false
  and public.is_company_operational_member(company_id)
  and exists (select 1 from public.support_tickets t
    where t.id = support_ticket_messages.ticket_id and t.company_id = support_ticket_messages.company_id)
);
drop policy if exists "company members read support messages" on public.support_ticket_messages;
create policy "operational members read support messages" on public.support_ticket_messages
for select using (is_internal = false and public.is_company_operational_member(company_id));

-- Permitir ao Financeiro gerenciar contas, lançamentos e cartões; caixa/PDV continuam bloqueados.
drop policy if exists "Company finance managers can manage financial accounts" on public.company_financial_accounts;
create policy "Company finance users can manage financial accounts" on public.company_financial_accounts
for all using (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]))
with check (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]));

drop policy if exists "finance roles manage company financial entries" on public.company_financial_entries;
create policy "finance users manage company financial entries" on public.company_financial_entries
for all using (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]))
with check (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]));

drop policy if exists "company_credit_cards_manage_finance" on public.company_credit_cards;
create policy "company_credit_cards_manage_finance" on public.company_credit_cards
for all using (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]))
with check (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]));

drop policy if exists "company_credit_card_purchases_manage_finance" on public.company_credit_card_purchases;
create policy "company_credit_card_purchases_manage_finance" on public.company_credit_card_purchases
for all using (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]))
with check (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]));

drop policy if exists "company_credit_card_invoices_manage_finance" on public.company_credit_card_invoices;
create policy "company_credit_card_invoices_manage_finance" on public.company_credit_card_invoices
for all using (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]))
with check (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]));

drop policy if exists "company_credit_card_installments_manage_finance" on public.company_credit_card_installments;
create policy "company_credit_card_installments_manage_finance" on public.company_credit_card_installments
for all using (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]))
with check (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]));

-- RPCs de cartão e transferência bancária devem reconhecer o perfil Financeiro.
do $$
declare fn record; definition text;
begin
  for fn in
    select p.oid from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public'
      and p.proname in ('create_company_card_purchase','pay_company_credit_card_invoice','transfer_company_financial_accounts')
  loop
    definition := pg_get_functiondef(fn.oid);
    definition := replace(definition, $old$array['owner','admin','manager']$old$, $new$array['owner','admin','manager','finance']$new$);
    definition := replace(definition, $old$array['owner', 'admin', 'manager']$old$, $new$array['owner', 'admin', 'manager', 'finance']$new$);
    execute definition;
  end loop;
end $$;

-- Operações de baixa e saldo usam funções controladas, pois gravam/consultam
-- movimentos do caixa que permanecem inacessíveis diretamente ao perfil Financeiro.
create or replace function public.list_company_financial_account_balances(p_company_id uuid)
returns table(account_id uuid,current_balance numeric,total_in numeric,total_out numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.has_company_role(p_company_id,array['owner','admin','manager','finance']::text[]) then
    raise exception 'Acesso não autorizado às contas financeiras.';
  end if;
  return query
  select a.id,
    (a.opening_balance+coalesce(sum(case when t.direction='in' then t.amount when t.direction='out' then -t.amount else 0 end),0))::numeric(14,2),
    coalesce(sum(case when t.direction='in' then t.amount else 0 end),0)::numeric(14,2),
    coalesce(sum(case when t.direction='out' then t.amount else 0 end),0)::numeric(14,2)
  from public.company_financial_accounts a
  left join public.cash_transactions t on t.company_id=a.company_id and t.financial_account_id=a.id
  where a.company_id=p_company_id and a.is_active=true
  group by a.id,a.opening_balance;
end;
$$;

create or replace function public.settle_financial_entry(
 p_company_id uuid,p_entry_id uuid,p_method text,p_financial_account_id uuid default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
 v_entry public.company_financial_entries%rowtype;
 v_tx uuid;
 v_account public.company_financial_accounts%rowtype;
 v_account_id uuid;
begin
 if auth.uid() is null or not public.has_company_role(p_company_id,array['owner','admin','manager','finance']::text[]) then
   raise exception 'Acesso não autorizado.';
 end if;
 if p_method not in ('pix','cash','debit_card','credit_card','bank_transfer','boleto','other') then
   raise exception 'Forma de pagamento inválida.';
 end if;
 select * into v_entry from public.company_financial_entries
 where id=p_entry_id and company_id=p_company_id for update;
 if not found then raise exception 'Lançamento não encontrado.'; end if;
 if v_entry.status<>'open' then raise exception 'Somente lançamentos em aberto podem ser baixados.'; end if;
 v_account_id:=coalesce(p_financial_account_id,v_entry.financial_account_id);
 if v_account_id is null then raise exception 'Selecione uma conta financeira para concluir a baixa.'; end if;
 select * into v_account from public.company_financial_accounts
 where id=v_account_id and company_id=p_company_id and is_active;
 if not found then raise exception 'Conta financeira não encontrada ou inativa.'; end if;
 if v_account.branch_id is not null and v_account.branch_id is distinct from v_entry.branch_id then
   raise exception 'A conta selecionada pertence a outra filial.';
 end if;
 update public.company_financial_entries
 set status='paid',payment_method=p_method,paid_at=now(),financial_account_id=v_account_id,updated_at=now()
 where id=p_entry_id and company_id=p_company_id;
 insert into public.cash_transactions(company_id,branch_id,financial_entry_id,financial_account_id,direction,category,description,amount,payment_method,occurred_at)
 values(p_company_id,v_entry.branch_id,p_entry_id,v_account_id,
   case when v_entry.entry_type='receivable' then 'in' else 'out' end,
   v_entry.category,v_entry.description,v_entry.amount,p_method,now())
 returning id into v_tx;
 return v_tx;
end;
$$;

-- Bloqueios adicionais para não expor caixa/PDV, assinatura ou suporte ao perfil Financeiro.
drop policy if exists "management or own cash sessions read" on public.cash_sessions;
create policy "management or own operational cash sessions read" on public.cash_sessions
for select using (
  public.has_company_role(company_id,array['owner','admin','manager']::text[])
  or (public.is_company_operational_member(company_id) and (opened_by=(select auth.uid()) or closed_by=(select auth.uid())))
);

drop policy if exists "company members can read subscriptions" on public.company_subscriptions;
create policy "operational members can read subscriptions" on public.company_subscriptions
for select using (public.is_company_operational_member(company_id));


-- RPCs legadas com SECURITY INVOKER também precisam validar o papel:
-- RLS de leitura não impede que um Financeiro chame funções que alteram estoque.
do $$
declare
  v_definition text;
  v_updated text;
begin
  v_definition := pg_get_functiondef('public.record_stock_movement(uuid,uuid,text,numeric,uuid,numeric,text)'::regprocedure);
  v_updated := replace(
    v_definition,
    'not public.is_company_member(p_company_id)',
    'not public.has_company_role(p_company_id,array[''owner'',''admin'',''manager'']::text[])'
  );
  if v_updated = v_definition then
    raise exception 'Could not harden record_stock_movement membership guard';
  end if;
  execute v_updated;

  v_definition := pg_get_functiondef('public.receive_company_purchase(uuid,uuid)'::regprocedure);
  v_updated := replace(
    v_definition,
    'not public.is_company_member(p_company_id)',
    'not public.has_company_role(p_company_id,array[''owner'',''admin'',''manager'']::text[])'
  );
  if v_updated = v_definition then
    raise exception 'Could not harden receive_company_purchase membership guard';
  end if;
  execute v_updated;
end $$;

-- Financeiro não deve gerar links de rastreamento para OS, pois isso expõe
-- uma ação operacional fora dos módulos financeiros.
do $$
declare
  v_definition text;
  v_updated text;
begin
  v_definition := pg_get_functiondef('public.create_company_service_order_tracking_link(uuid,uuid)'::regprocedure);
  v_updated := replace(
    v_definition,
    'not public.is_company_member(p_company_id)',
    'not public.is_company_operational_member(p_company_id)'
  );
  if v_updated = v_definition then
    raise exception 'Could not harden service-order tracking link membership guard';
  end if;
  execute v_updated;
end $$;
