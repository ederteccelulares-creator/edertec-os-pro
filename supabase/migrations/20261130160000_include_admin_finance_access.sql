-- O perfil principal da empresa (admin), proprietário e gerente acessam o Financeiro.
-- O isolamento por empresa permanece obrigatório.

drop policy if exists "Owner manager and finance manage financial accounts" on public.company_financial_accounts;
create policy "Company leadership and finance manage financial accounts"
on public.company_financial_accounts for all to authenticated
using (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]))
with check (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]));

drop policy if exists "Owner manager and finance manage financial entries" on public.company_financial_entries;
create policy "Company leadership and finance manage financial entries"
on public.company_financial_entries for all to authenticated
using (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]))
with check (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]));

drop policy if exists "Owner manager and finance manage credit cards" on public.company_credit_cards;
create policy "Company leadership and finance manage credit cards"
on public.company_credit_cards for all to authenticated
using (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]))
with check (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]));

drop policy if exists "Owner manager and finance manage card purchases" on public.company_credit_card_purchases;
create policy "Company leadership and finance manage card purchases"
on public.company_credit_card_purchases for all to authenticated
using (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]))
with check (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]));

drop policy if exists "Owner manager and finance manage card invoices" on public.company_credit_card_invoices;
create policy "Company leadership and finance manage card invoices"
on public.company_credit_card_invoices for all to authenticated
using (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]))
with check (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]));

drop policy if exists "Owner manager and finance manage card installments" on public.company_credit_card_installments;
create policy "Company leadership and finance manage card installments"
on public.company_credit_card_installments for all to authenticated
using (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]))
with check (public.has_company_role(company_id, array['owner','admin','manager','finance']::text[]));

-- Atualiza as funções financeiras com verificação explícita por empresa.
do $$
declare fn record; definition text; updated text;
begin
  for fn in
    select p.oid, p.proname
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public'
      and p.proname in ('create_company_card_purchase','pay_company_credit_card_invoice',
        'transfer_company_financial_accounts','list_company_financial_account_balances','settle_financial_entry')
  loop
    definition := pg_get_functiondef(fn.oid);
    updated := regexp_replace(definition,
      'array[[:space:]]*\\[[^]]*\\]',
      'array[''owner'',''admin'',''manager'',''finance'']',
      'gi');
    if updated=definition then
      raise exception 'Não foi possível atualizar a permissão da função %',fn.proname;
    end if;
    execute updated;
  end loop;
end $$;

notify pgrst, 'reload schema';
