-- Customer credit ledger: manual positive credits, scoped to company and customer.
create table if not exists public.company_customer_credits (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  branch_id uuid null references public.branches(id) on delete set null,
  amount numeric(12,2) not null check (amount > 0),
  description text not null,
  notes text null,
  created_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists company_customer_credits_company_customer_idx
  on public.company_customer_credits(company_id, customer_id, created_at desc);

alter table public.company_customer_credits enable row level security;

drop policy if exists "Management reads customer credits" on public.company_customer_credits;
create policy "Management reads customer credits"
  on public.company_customer_credits
  for select to authenticated
  using (public.has_company_role(company_id, array['owner','admin','manager']::text[]));

drop policy if exists "Management creates customer credits" on public.company_customer_credits;
create policy "Management creates customer credits"
  on public.company_customer_credits
  for insert to authenticated
  with check (
    public.has_company_role(company_id, array['owner','admin','manager']::text[])
    and exists (
      select 1 from public.customers c
      where c.id = company_customer_credits.customer_id
        and c.company_id = company_customer_credits.company_id
    )
    and (
      company_customer_credits.branch_id is null
      or exists (
        select 1 from public.branches b
        where b.id = company_customer_credits.branch_id
          and b.company_id = company_customer_credits.company_id
      )
    )
  );
