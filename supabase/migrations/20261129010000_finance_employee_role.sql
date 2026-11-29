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

drop policy if exists "management or own POS sales read" on public.company_pos_sales;
create policy "management or own operational POS sales read" on public.company_pos_sales
for select using (
  public.has_company_role(company_id, array['owner','admin','manager']::text[])
  or (public.is_company_operational_member(company_id) and created_by = (select auth.uid()))
);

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
