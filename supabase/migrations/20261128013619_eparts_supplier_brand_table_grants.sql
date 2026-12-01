-- Allow authenticated company managers and linked suppliers to query the
-- supplier-brand table; row-level policies continue to enforce tenant scope.
grant select, insert, update, delete
  on table public.eparts_supplier_brands
  to authenticated;
