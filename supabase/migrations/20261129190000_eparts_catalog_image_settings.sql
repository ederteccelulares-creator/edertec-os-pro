create table if not exists public.eparts_catalog_settings (
  company_id uuid primary key references public.companies(id) on delete cascade,
  hero_image_url text,
  banner_image_url text,
  category_images jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.eparts_catalog_settings enable row level security;
drop policy if exists eparts_catalog_settings_public_read on public.eparts_catalog_settings;
create policy eparts_catalog_settings_public_read on public.eparts_catalog_settings
for select to anon, authenticated using (true);
drop policy if exists eparts_catalog_settings_company_manage on public.eparts_catalog_settings;
create policy eparts_catalog_settings_company_manage on public.eparts_catalog_settings
for all to authenticated
using (exists (
  select 1 from public.company_members m
  where m.company_id = eparts_catalog_settings.company_id
    and m.user_id = auth.uid() and m.is_active = true
    and m.role in ('owner','admin','manager')
))
with check (exists (
  select 1 from public.company_members m
  where m.company_id = eparts_catalog_settings.company_id
    and m.user_id = auth.uid() and m.is_active = true
    and m.role in ('owner','admin','manager')
));
grant select on public.eparts_catalog_settings to anon, authenticated;
grant insert, update, delete on public.eparts_catalog_settings to authenticated;
