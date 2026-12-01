-- Explicit grants for the supplier balance and payout RPCs.
-- Both functions are created by the earlier supplier-balance migration.
grant execute on function public.eparts_supplier_balances(uuid) to authenticated;
grant execute on function public.eparts_register_supplier_payout(uuid,uuid,numeric,text,uuid,text,text) to authenticated;
