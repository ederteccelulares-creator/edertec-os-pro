-- Eparts category catalog, scoped to the owning company.
create table if not exists public.eparts_categories (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint eparts_categories_name_check check (length(btrim(name)) >= 2),
  constraint eparts_categories_company_id_name_key unique (company_id, name),
  constraint eparts_categories_id_company_id_key unique (id, company_id)
);
create index if not exists eparts_categories_company_name_idx
  on public.eparts_categories(company_id, name);
alter table public.eparts_categories enable row level security;
drop policy if exists eparts_categories_company_members on public.eparts_categories;
create policy eparts_categories_company_members
  on public.eparts_categories for all to authenticated
  using (
    exists (
      select 1 from public.company_members m
      where m.company_id=eparts_categories.company_id
        and m.user_id=auth.uid() and m.is_active=true
        and m.role in ('owner','admin','manager')
    )
  )
  with check (
    exists (
      select 1 from public.company_members m
      where m.company_id=eparts_categories.company_id
        and m.user_id=auth.uid() and m.is_active=true
        and m.role in ('owner','admin','manager')
    )
  );
