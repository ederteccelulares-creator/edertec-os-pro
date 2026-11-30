-- Habilita eventos em tempo real para notificações administrativas da EPARTS.
do $$
begin
  if not exists (select 1 from pg_publication where pubname='supabase_realtime') then
    execute 'create publication supabase_realtime';
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname='supabase_realtime'
      and schemaname='public' and tablename='eparts_sales'
  ) then
    alter publication supabase_realtime add table public.eparts_sales;
  end if;

  if to_regclass('public.eparts_supplier_payment_requests') is not null
     and not exists (
       select 1 from pg_publication_tables
       where pubname='supabase_realtime'
         and schemaname='public' and tablename='eparts_supplier_payment_requests'
     ) then
    alter publication supabase_realtime add table public.eparts_supplier_payment_requests;
  end if;
end $$;
