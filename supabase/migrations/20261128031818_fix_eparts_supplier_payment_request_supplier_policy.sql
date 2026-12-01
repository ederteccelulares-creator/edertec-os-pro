-- Keep disabled suppliers from reading historical payout requests.
alter policy eparts_supplier_payment_requests_supplier_read
  on public.eparts_supplier_payment_requests
  using (
    exists (
      select 1 from public.eparts_suppliers s
      where s.id=eparts_supplier_payment_requests.supplier_id
        and s.company_id=eparts_supplier_payment_requests.company_id
        and s.user_id=auth.uid()
        and s.is_active=true
    )
  );
