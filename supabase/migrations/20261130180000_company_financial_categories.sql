create table if not exists public.company_financial_categories (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  entry_type text not null check (entry_type in ('payable','receivable')),
  name text not null check (length(btrim(name)) between 1 and 60),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint company_financial_categories_company_type_name_key unique (company_id, entry_type, name)
);

create index if not exists company_financial_categories_company_type_active_idx
  on public.company_financial_categories (company_id, entry_type, is_active);

alter table public.company_financial_categories enable row level security;
revoke all on table public.company_financial_categories from anon, authenticated;
grant select, insert, update, delete on table public.company_financial_categories to authenticated;

drop policy if exists "Company leadership and finance manage financial categories" on public.company_financial_categories;
create policy "Company leadership and finance manage financial categories"
  on public.company_financial_categories
  for all
  to authenticated
  using (public.has_company_finance_access(company_id))
  with check (public.has_company_finance_access(company_id));

insert into public.company_financial_categories (company_id, entry_type, name)
select c.id, t.entry_type, t.name
from public.companies c
cross join (values
  ('payable','Aluguel'),('payable','Água'),('payable','Energia elétrica'),
  ('payable','Internet e telefone'),('payable','Fornecedores'),('payable','Salários'),
  ('payable','Impostos e taxas'),('payable','Marketing'),('payable','Manutenção'),
  ('payable','Despesas gerais'),
  ('receivable','Vendas'),('receivable','Serviços'),('receivable','Acessórios'),
  ('receivable','Aparelhos'),('receivable','Outras receitas')
) as t(entry_type,name)
where c.name <> 'Eparts'
on conflict (company_id, entry_type, name) do nothing;