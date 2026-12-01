-- Ensure disabled Eparts suppliers cannot read payout records or their own supplier row.
-- This is a tenant-scoped RLS hardening change; it does not modify existing business data.

ALTER POLICY eparts_supplier_payouts_read
ON public.eparts_supplier_payouts
USING (
  EXISTS (
    SELECT 1
    FROM public.eparts_suppliers s
    WHERE s.id = eparts_supplier_payouts.supplier_id
      AND s.company_id = eparts_supplier_payouts.company_id
      AND s.user_id = (SELECT auth.uid())
      AND s.is_active = true
  )
);

ALTER POLICY eparts_supplier_self_read
ON public.eparts_suppliers
USING (
  user_id = (SELECT auth.uid())
  AND is_active = true
);
