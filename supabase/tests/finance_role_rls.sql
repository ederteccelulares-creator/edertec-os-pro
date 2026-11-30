-- Finance role: positive access to its own company's finance data and denial of operational/cross-tenant data.
-- Run after tenant_isolation_rls.sql in the disposable CI database.

\set ON_ERROR_STOP on

INSERT INTO auth.users (id,email)
VALUES
  ('30000000-0000-4000-8000-000000000003','finance-a@example.invalid'),
  ('40000000-0000-4000-8000-000000000004','manager-a@example.invalid'),
  ('50000000-0000-4000-8000-000000000005','admin-a@example.invalid');

INSERT INTO public.company_members(company_id,user_id,role,is_active)
SELECT a.id,'40000000-0000-4000-8000-000000000004','manager',true
FROM public.companies a WHERE a.name='Tenant A';

INSERT INTO public.company_members(company_id,user_id,role,is_active)
SELECT a.id,'50000000-0000-4000-8000-000000000005','admin',true
FROM public.companies a WHERE a.name='Tenant A';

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

-- The company owner and manager now have full access to the company Financeiro
-- module, while the administrator profile remains outside this explicit grant.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
DO $owner$
DECLARE company_a uuid; company_b uuid;
BEGIN
  SELECT id INTO company_a FROM public.companies WHERE name='Tenant A';
  SELECT id INTO company_b FROM public.companies WHERE name='Tenant B';
  IF (SELECT count(*) FROM public.company_financial_accounts) <> 1
     OR EXISTS (SELECT 1 FROM public.company_financial_accounts WHERE account_name='Conta Financeira B') THEN
    RAISE EXCEPTION 'Company owner cannot access exactly its own financial accounts';
  END IF;
  IF (SELECT count(*) FROM public.list_company_financial_account_balances(company_a)) <> 1 THEN
    RAISE EXCEPTION 'Company owner cannot retrieve its own financial account balance';
  END IF;
  BEGIN
    PERFORM * FROM public.list_company_financial_account_balances(company_b);
    RAISE EXCEPTION 'Company owner unexpectedly retrieved another company balance';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'Company owner unexpectedly retrieved another company balance' THEN RAISE; END IF;
  END;
END;
$owner$;

SELECT set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000004',false);
DO $manager$
DECLARE company_a uuid;
BEGIN
  SELECT id INTO company_a FROM public.companies WHERE name='Tenant A';
  IF (SELECT count(*) FROM public.company_financial_accounts) <> 1 THEN
    RAISE EXCEPTION 'Company manager cannot access its own financial accounts';
  END IF;
  IF (SELECT count(*) FROM public.list_company_financial_account_balances(company_a)) <> 1 THEN
    RAISE EXCEPTION 'Company manager cannot retrieve its own financial account balance';
  END IF;
END;
$manager$;

SELECT set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000005',false);
DO $admin$
BEGIN
  IF (SELECT count(*) FROM public.company_financial_accounts) <> 0 THEN
    RAISE EXCEPTION 'Administrator unexpectedly received Financeiro module access';
  END IF;
END;
$admin$;

-- Um administrador secundário só recebe acesso se o e-mail autenticado
-- corresponder ao cadastro do titular da própria empresa.
INSERT INTO public.employees(company_id,user_id,name,email,username,is_active)
SELECT c.id,'50000000-0000-4000-8000-000000000005','Titular Tenant A','admin-a@example.invalid','admin-primary',true
FROM public.companies c WHERE c.name='Tenant A';

RESET ROLE;
UPDATE public.companies c SET primary_user_id='50000000-0000-4000-8000-000000000005'
WHERE c.name='Tenant A';
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000005',false);

DO $primary_email$
DECLARE company_a uuid;
BEGIN
  SELECT id INTO company_a FROM public.companies WHERE name='Tenant A';
  IF NOT public.has_company_finance_access(company_a) THEN
    RAISE EXCEPTION 'Primary company email did not receive Financeiro access';
  END IF;
  IF (SELECT count(*) FROM public.company_financial_accounts) <> 1 THEN
    RAISE EXCEPTION 'Primary company email cannot access its own financial account';
  END IF;
END;
$primary_email$;
RESET ROLE;

\echo 'Finance RLS tests passed: finance, owner and manager can access own-company finance; admin, cross-company and operational data remain denied.'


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
