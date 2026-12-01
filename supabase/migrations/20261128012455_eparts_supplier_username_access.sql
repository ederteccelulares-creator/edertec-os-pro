-- Unique supplier login name, case-insensitive across Eparts.
alter table public.eparts_suppliers
  add column if not exists username text;
create unique index if not exists eparts_suppliers_username_unique
  on public.eparts_suppliers(lower(username))
  where username is not null;
