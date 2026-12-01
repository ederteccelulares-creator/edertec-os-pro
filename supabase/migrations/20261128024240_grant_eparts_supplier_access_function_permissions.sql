-- Supplier balance and payout-request operations are exposed only to
-- authenticated supplier sessions; the SECURITY DEFINER functions validate
-- the supplier identity and company membership internally.
grant execute on function public.eparts_supplier_balances(uuid) to authenticated;
grant execute on function public.eparts_request_supplier_payment(numeric,text) to authenticated;
