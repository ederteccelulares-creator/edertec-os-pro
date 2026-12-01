-- Eparts supplier access regression checks.
-- Runs only in the disposable PostgreSQL CI database after all migrations.

\set ON_ERROR_STOP on

DO $$
DECLARE
  payout_policy text;
  self_policy text;
BEGIN
  SELECT qual INTO payout_policy
  FROM pg_policies
  WHERE schemaname='public'
    AND tablename='eparts_supplier_payouts'
    AND policyname='eparts_supplier_payouts_read'
    AND cmd='SELECT';

  IF payout_policy IS NULL OR payout_policy !~* 'is_active\s*=\s*true' THEN
    RAISE EXCEPTION 'Eparts payout SELECT policy must require an active supplier';
  END IF;

  SELECT qual INTO self_policy
  FROM pg_policies
  WHERE schemaname='public'
    AND tablename='eparts_suppliers'
    AND policyname='eparts_supplier_self_read'
    AND cmd='SELECT';

  IF self_policy IS NULL OR self_policy !~* 'is_active\s*=\s*true' THEN
    RAISE EXCEPTION 'Eparts supplier self-read policy must require an active supplier';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public'
      AND c.relname IN ('eparts_suppliers','eparts_supplier_payouts')
      AND c.relrowsecurity
    GROUP BY n.nspname
    HAVING count(*)=2
  ) THEN
    RAISE EXCEPTION 'RLS must remain enabled on Eparts supplier and payout tables';
  END IF;
END;
$$;

\echo 'Eparts inactive-supplier RLS regression checks passed.'
