-- Authenticated users rely on RLS for company-scoped category management.
grant all privileges on table public.eparts_categories to authenticated;
