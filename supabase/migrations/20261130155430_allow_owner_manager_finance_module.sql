-- Edertec OS Pro: liberar o módulo financeiro ao proprietário e aos gerentes.
-- O perfil Financeiro mantém o acesso exclusivo já existente; administradores,
-- atendentes e técnicos não recebem acesso por esta migration.

-- Contas bancárias.
drop policy if exists "Only finance role manages financial accounts" on public.company_financial_accounts;
drop policy if exists "Company finance users can manage financial accounts" on public.company_financial_accounts;
drop policy if exists "Company members can read financial accounts" on public.company_financial_accounts;
create policy "Owner manager and finance manage financial accounts"
on public.company_financial_accounts for all to authenticated
using (public.has_company_role(company_id, array['owner','manager','finance']::text[]))
with check (public.has_company_role(company_id, array['owner','manager','finance']::text[]));

-- Lançamentos a pagar/receber.
drop policy if exists "Only finance role manages financial entries" on public.company_financial_entries;
drop policy if exists "finance users manage company financial entries" on public.company_financial_entries;
drop policy if exists "members can manage company financial entries" on public.company_financial_entries;
create policy "Owner manager and finance manage financial entries"
on public.company_financial_entries for all to authenticated
using (public.has_company_role(company_id, array['owner','manager','finance']::text[]))
with check (public.has_company_role(company_id, array['owner','manager','finance']::text[]));

-- Cartões, compras, faturas e parcelas.
drop policy if exists "Only finance role manages credit cards" on public.company_credit_cards;
drop policy if exists "company_credit_cards_manage_finance" on public.company_credit_cards;
drop policy if exists "company_credit_cards_select_member" on public.company_credit_cards;
create policy "Owner manager and finance manage credit cards"
on public.company_credit_cards for all to authenticated
using (public.has_company_role(company_id, array['owner','manager','finance']::text[]))
with check (public.has_company_role(company_id, array['owner','manager','finance']::text[]));

drop policy if exists "Only finance role manages card purchases" on public.company_credit_card_purchases;
drop policy if exists "company_credit_card_purchases_manage_finance" on public.company_credit_card_purchases;
drop policy if exists "company_credit_card_purchases_select_member" on public.company_credit_card_purchases;
create policy "Owner manager and finance manage card purchases"
on public.company_credit_card_purchases for all to authenticated
using (public.has_company_role(company_id, array['owner','manager','finance']::text[]))
with check (public.has_company_role(company_id, array['owner','manager','finance']::text[]));

drop policy if exists "Only finance role manages card invoices" on public.company_credit_card_invoices;
drop policy if exists "company_credit_card_invoices_manage_finance" on public.company_credit_card_invoices;
drop policy if exists "company_credit_card_invoices_select_member" on public.company_credit_card_invoices;
create policy "Owner manager and finance manage card invoices"
on public.company_credit_card_invoices for all to authenticated
using (public.has_company_role(company_id, array['owner','manager','finance']::text[]))
with check (public.has_company_role(company_id, array['owner','manager','finance']::text[]));

drop policy if exists "Only finance role manages card installments" on public.company_credit_card_installments;
drop policy if exists "company_credit_card_installments_manage_finance" on public.company_credit_card_installments;
drop policy if exists "company_credit_card_installments_select_member" on public.company_credit_card_installments;
create policy "Owner manager and finance manage card installments"
on public.company_credit_card_installments for all to authenticated
using (public.has_company_role(company_id, array['owner','manager','finance']::text[]))
with check (public.has_company_role(company_id, array['owner','manager','finance']::text[]));

-- RPCs financeiras: o proprietário e o gerente também podem executar as
-- operações necessárias dentro da própria empresa. O isolamento por company_id
-- continua validado pelas funções.
do $$
declare
  fn record;
  definition text;
  updated text;
begin
  for fn in
    select p.oid, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'create_company_card_purchase',
        'pay_company_credit_card_invoice',
        'transfer_company_financial_accounts',
        'list_company_financial_account_balances',
        'settle_financial_entry'
      )
  loop
    definition := pg_get_functiondef(fn.oid);
    updated := regexp_replace(
      definition,
      'array[[:space:]]*\[[^]]*\]',
      'array[''owner'',''manager'',''finance'']',
      'gi'
    );
    if updated = definition then
      raise exception 'Não foi possível localizar a regra de acesso financeiro na função %', fn.proname;
    end if;
    execute updated;
  end loop;
end $$;

notify pgrst, 'reload schema';
