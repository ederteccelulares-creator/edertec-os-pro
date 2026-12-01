-- Explicit authenticated privileges for Eparts operational tables.
grant select, insert, update, delete on table
  public.eparts_brands,
  public.eparts_suppliers,
  public.eparts_customers,
  public.eparts_products,
  public.eparts_sales,
  public.eparts_sale_items
to authenticated;
grant select on table public.eparts_supplier_payouts to authenticated;
