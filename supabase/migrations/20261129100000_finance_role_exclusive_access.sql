-- Somente o perfil Financeiro pode acessar e administrar os módulos financeiros.
-- Caixa operacional permanece disponível conforme as permissões próprias de caixa.

-- Contas bancárias: remover leitura ampla e gestão por owner/admin/manager.
drop policy if exists "Company members can read financial accounts" on public.company_financial_accounts;
drop policy if exists "Company finance managers can manage financial accounts" on public.company_financial_accounts;
drop policy if exists "Company finance users can manage financial accounts" on public.company_financial_accounts;
create policy "Only finance role manages financial accounts"
on public.company_financial_accounts for all to authenticated
using (public.has_company_role(company_id, array['finance']::text[]))
with check (public.has_company_role(company_id, array['finance']::text[]));

-- Contas a pagar/receber.
drop policy if exists "members can manage company financial entries" on public.company_financial_entries;
drop policy if exists "finance roles manage company financial entries" on public.company_financial_entries;
drop policy if exists "finance users manage company financial entries" on public.company_financial_entries;
create policy "Only finance role manages financial entries"
on public.company_financial_entries for all to authenticated
using (public.has_company_role(company_id, array['finance']::text[]))
with check (public.has_company_role(company_id, array['finance']::text[]));

-- Cartões, compras, faturas e parcelas: retirar também políticas antigas de leitura para todos os membros.
drop policy if exists "company_credit_cards_select_member" on public.company_credit_cards;
drop policy if exists "company_credit_cards_manage_finance" on public.company_credit_cards;
create policy "Only finance role manages credit cards"
on public.company_credit_cards for all to authenticated
using (public.has_company_role(company_id, array['finance']::text[]))
with check (public.has_company_role(company_id, array['finance']::text[]));

drop policy if exists "company_credit_card_purchases_select_member" on public.company_credit_card_purchases;
drop policy if exists "company_credit_card_purchases_manage_finance" on public.company_credit_card_purchases;
create policy "Only finance role manages card purchases"
on public.company_credit_card_purchases for all to authenticated
using (public.has_company_role(company_id, array['finance']::text[]))
with check (public.has_company_role(company_id, array['finance']::text[]));

drop policy if exists "company_credit_card_invoices_select_member" on public.company_credit_card_invoices;
drop policy if exists "company_credit_card_invoices_manage_finance" on public.company_credit_card_invoices;
create policy "Only finance role manages card invoices"
on public.company_credit_card_invoices for all to authenticated
using (public.has_company_role(company_id, array['finance']::text[]))
with check (public.has_company_role(company_id, array['finance']::text[]));

drop policy if exists "company_credit_card_installments_select_member" on public.company_credit_card_installments;
drop policy if exists "company_credit_card_installments_manage_finance" on public.company_credit_card_installments;
create policy "Only finance role manages card installments"
on public.company_credit_card_installments for all to authenticated
using (public.has_company_role(company_id, array['finance']::text[]))
with check (public.has_company_role(company_id, array['finance']::text[]));

-- RPCs financeiras também exigem exclusivamente o perfil Financeiro.
do $$
declare fn record; definition text; updated text;
begin
  for fn in
    select p.oid, p.proname
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public'
      and p.proname in (
        'create_company_card_purchase',
        'pay_company_credit_card_invoice',
        'transfer_company_financial_accounts',
        'list_company_financial_account_balances',
        'settle_financial_entry'
      )
  loop
    definition := pg_get_functiondef(fn.oid);
    updated := definition;
    updated := replace(updated, 'array[''owner'',''admin'',''manager'',''finance'']', 'array[''finance'']');
    updated := replace(updated, 'array[''owner'', ''admin'', ''manager'', ''finance'']', 'array[''finance'']');
    updated := replace(updated, 'array[''owner'',''admin'',''manager'']', 'array[''finance'']');
    updated := replace(updated, 'array[''owner'', ''admin'', ''manager'']', 'array[''finance'']');
    if updated = definition then
      raise exception 'Finance permission guard not found in function %', fn.proname;
    end if;
    execute updated;
  end loop;
end $$;

notify pgrst, 'reload schema';
