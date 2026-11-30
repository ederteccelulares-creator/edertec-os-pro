-- Acesso financeiro: proprietário/gerente/financeiro e titular identificado
-- pelo e-mail de cadastro do funcionário vinculado à própria empresa.
create or replace function public.has_company_finance_access(target_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and (
    public.has_company_role(target_company_id, array['owner','manager','finance']::text[])
    or exists (
      select 1
      from public.employees e
      join auth.users u on u.id = auth.uid()
      where e.company_id = target_company_id
        and e.user_id = auth.uid()
        and e.is_active = true
        and nullif(trim(e.email), '') is not null
        and lower(trim(e.email)) = lower(trim(coalesce(u.email, '')))
    )
  );
$$;

revoke all on function public.has_company_finance_access(uuid) from public;
grant execute on function public.has_company_finance_access(uuid) to authenticated;

drop policy if exists "Company leadership and finance manage financial accounts" on public.company_financial_accounts;
create policy "Company leadership and finance manage financial accounts"
on public.company_financial_accounts for all to authenticated
using (public.has_company_finance_access(company_id))
with check (public.has_company_finance_access(company_id));

drop policy if exists "Company leadership and finance manage financial entries" on public.company_financial_entries;
create policy "Company leadership and finance manage financial entries"
on public.company_financial_entries for all to authenticated
using (public.has_company_finance_access(company_id))
with check (public.has_company_finance_access(company_id));

drop policy if exists "Company leadership and finance manage credit cards" on public.company_credit_cards;
create policy "Company leadership and finance manage credit cards"
on public.company_credit_cards for all to authenticated
using (public.has_company_finance_access(company_id))
with check (public.has_company_finance_access(company_id));

drop policy if exists "Company leadership and finance manage card purchases" on public.company_credit_card_purchases;
create policy "Company leadership and finance manage card purchases"
on public.company_credit_card_purchases for all to authenticated
using (public.has_company_finance_access(company_id))
with check (public.has_company_finance_access(company_id));

drop policy if exists "Company leadership and finance manage card invoices" on public.company_credit_card_invoices;
create policy "Company leadership and finance manage card invoices"
on public.company_credit_card_invoices for all to authenticated
using (public.has_company_finance_access(company_id))
with check (public.has_company_finance_access(company_id));

drop policy if exists "Company leadership and finance manage card installments" on public.company_credit_card_installments;
create policy "Company leadership and finance manage card installments"
on public.company_credit_card_installments for all to authenticated
using (public.has_company_finance_access(company_id))
with check (public.has_company_finance_access(company_id));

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
    updated := replace(definition,
      'public.has_company_role(p_company_id,array[''owner'',''admin'',''manager'',''finance'']::text[])',
      'public.has_company_finance_access(p_company_id)');
    updated := replace(updated,
      'public.has_company_role(p_company_id,array[''owner'',''admin'',''manager'',''finance''])',
      'public.has_company_finance_access(p_company_id)');
    if updated=definition then
      raise exception 'Não foi possível atualizar a permissão da função %',fn.proname;
    end if;
    execute updated;
  end loop;
end $$;

notify pgrst, 'reload schema';
