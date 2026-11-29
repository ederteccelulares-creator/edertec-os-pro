-- Correct tenant and branch ownership checks for customer credit ledger.
-- Credits remain append-only: no UPDATE or DELETE policy is intentionally provided.
drop policy if exists "Management creates customer credits" on public.company_customer_credits;

create policy "Management creates customer credits"
  on public.company_customer_credits
  for insert
  to authenticated
  with check (
    public.has_company_role(
      company_id,
      array['owner','admin','manager']::text[]
    )
    and exists (
      select 1
      from public.customers c
      where c.id = company_customer_credits.customer_id
        and c.company_id = company_customer_credits.company_id
    )
    and (
      company_customer_credits.branch_id is null
      or exists (
        select 1
        from public.branches b
        where b.id = company_customer_credits.branch_id
          and b.company_id = company_customer_credits.company_id
      )
    )
  );
