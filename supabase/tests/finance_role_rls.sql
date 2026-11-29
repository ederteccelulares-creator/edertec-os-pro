-- Finance role: positive access to its own company's finance data and denial of operational/cross-tenant data.
-- Run after tenant_isolation_rls.sql in the disposable CI database.

\set ON_ERROR_STOP on

INSERT INTO auth.users (id,email)
VALUES ('30000000-0000-4000-8000-000000000003','finance-a@example.invalid');

INSERT INTO public.company_members(company_id,user_id,role,is_active)
SELECT a.id,'30000000-0000-4000-8000-000000000003','finance',true
FROM public.companies a WHERE a.name='Tenant A';

INSERT INTO public.company_financial_accounts(company_id,account_name,bank_name,account_type,opening_balance)
SELECT a.id,'Conta Financeira A','Banco Teste','checking',125.50
FROM public.companies a WHERE a.name='Tenant A';

INSERT INTO public.company_financial_accounts(company_id,account_name,bank_name,account_type,opening_balance)
SELECT b.id,'Conta Financeira B','Banco Teste','checking',999.00
FROM public.companies b WHERE b.name='Tenant B';

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT ON public.company_financial_accounts,public.customers,public.products,
  public.service_orders,public.company_pos_sales,public.cash_sessions TO authenticated;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000003',false);

DO $$
DECLARE
  company_a uuid;
  company_b uuid;
BEGIN
  SELECT id INTO company_a FROM public.companies WHERE name='Tenant A';
  SELECT id INTO company_b FROM public.companies WHERE name='Tenant B';

  IF NOT public.has_company_role(company_a,ARRAY['finance']::text[]) THEN
    RAISE EXCEPTION 'Finance user cannot access its own company role';
  END IF;
  IF public.has_company_role(company_b,ARRAY['finance']::text[]) THEN
    RAISE EXCEPTION 'Finance user has an unexpected role in another company';
  END IF;

  IF (SELECT count(*) FROM public.company_financial_accounts) <> 1
     OR EXISTS (SELECT 1 FROM public.company_financial_accounts WHERE account_name='Conta Financeira B') THEN
    RAISE EXCEPTION 'Finance user cannot see exactly its own company financial account';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='company_pos_sales'
      AND policyname='company_pos_sales_read'
  ) OR EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='company_pos_sale_items'
      AND policyname='company_pos_sale_items_read'
  ) THEN
    RAISE EXCEPTION 'Legacy broad POS read policies remain active';
  END IF;

  IF (SELECT count(*) FROM public.customers) <> 0
     OR (SELECT count(*) FROM public.products) <> 0
     OR (SELECT count(*) FROM public.service_orders) <> 0
     OR (SELECT count(*) FROM public.company_pos_sales) <> 0
     OR (SELECT count(*) FROM public.cash_sessions) <> 0 THEN
    RAISE EXCEPTION 'Finance user can access operational, POS, or cash-session data';
  END IF;

  IF (SELECT count(*) FROM public.list_company_financial_account_balances(company_a)) <> 1 THEN
    RAISE EXCEPTION 'Finance user cannot retrieve its own financial account balance';
  END IF;

  BEGIN
    PERFORM * FROM public.list_company_financial_account_balances(company_b);
    RAISE EXCEPTION 'Finance user unexpectedly retrieved another company balance';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'Finance user unexpectedly retrieved another company balance' THEN
      RAISE;
    END IF;
  END;
END;
$$;

RESET ROLE;
\echo 'Finance role RLS tests passed: own-company finance allowed; cross-company and operational data denied.'


-- Finance users must not invoke legacy RPCs that mutate stock or touch OS workflow.
SET ROLE authenticated;
DO $finance$
BEGIN
  BEGIN
    PERFORM public.record_stock_movement(
      (SELECT id FROM public.companies WHERE name='Tenant A'),
      '00000000-0000-4000-8000-000000000099'::uuid,
      'in',1,NULL,0,'finance permission test'
    );
    RAISE EXCEPTION 'Finance user unexpectedly invoked record_stock_movement';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'Finance user unexpectedly invoked record_stock_movement' THEN RAISE; END IF;
  END;

  BEGIN
    PERFORM public.receive_company_purchase(
      (SELECT id FROM public.companies WHERE name='Tenant A'),
      '00000000-0000-4000-8000-000000000099'::uuid
    );
    RAISE EXCEPTION 'Finance user unexpectedly invoked receive_company_purchase';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'Finance user unexpectedly invoked receive_company_purchase' THEN RAISE; END IF;
  END;

  BEGIN
    PERFORM public.create_company_service_order_tracking_link(
      (SELECT id FROM public.companies WHERE name='Tenant A'),
      '00000000-0000-4000-8000-000000000099'::uuid
    );
    RAISE EXCEPTION 'Finance user unexpectedly created a service-order tracking link';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'Finance user unexpectedly created a service-order tracking link' THEN RAISE; END IF;
  END;
END;
$finance$;
RESET ROLE;
