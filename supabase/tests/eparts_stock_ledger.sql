-- Eparts stock ledger regression checks.
-- Runs after all migrations in the disposable PostgreSQL CI database.

\set ON_ERROR_STOP on

DO $$
DECLARE
  fn regprocedure;
  body text;
  expected regprocedure[] := ARRAY[
    'public.eparts_public_checkout(uuid,jsonb,text,text,text,jsonb,text)'::regprocedure,
    'public.eparts_create_sale(uuid,jsonb,uuid,text,text,text,jsonb,text,numeric,numeric,text)'::regprocedure,
    'public.eparts_update_sale(uuid,uuid,text,text)'::regprocedure,
    'public.eparts_finalize_pos_sale(uuid,jsonb,text,text,numeric,text)'::regprocedure,
    'public.eparts_cancel_pos_sale(uuid,uuid,text)'::regprocedure
  ];
BEGIN
  FOREACH fn IN ARRAY expected LOOP
    SELECT upper(pg_get_functiondef(fn)) INTO body;
    IF position('INSERT INTO PUBLIC.EPARTS_STOCK_MOVEMENTS' IN body)=0 THEN
      RAISE EXCEPTION 'Stock ledger insert missing from %',fn;
    END IF;
  END LOOP;

  SELECT upper(pg_get_functiondef('public.eparts_create_sale(uuid,jsonb,uuid,text,text,text,jsonb,text,numeric,numeric,text)'::regprocedure))
    INTO body;
  IF position('SUM((CART_ITEM->>''QUANTITY'')::NUMERIC)' IN body)=0 THEN
    RAISE EXCEPTION 'Administrative sale must validate aggregate quantity for repeated product lines';
  END IF;

  SELECT upper(pg_get_functiondef('public.eparts_update_sale(uuid,uuid,text,text)'::regprocedure))
    INTO body;
  IF position('SALE_REVERSAL' IN body)=0 OR position('STOCK_RESTORED_AT IS NULL' IN body)=0 THEN
    RAISE EXCEPTION 'Order cancellation must record a reversal and remain idempotent';
  END IF;

  SELECT upper(pg_get_functiondef('public.eparts_cancel_pos_sale(uuid,uuid,text)'::regprocedure))
    INTO body;
  IF position('SALE_REVERSAL' IN body)=0 OR position('STOCK_RESTORED_AT IS NOT NULL' IN body)=0 THEN
    RAISE EXCEPTION 'POS cancellation must record a reversal and prevent duplicate restore';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.eparts_stock_movements'::regclass
      AND conname='eparts_stock_movements_movement_type_check'
  ) THEN
    RAISE EXCEPTION 'Stock movement type constraint is missing';
  END IF;
END;
$$;

\echo 'Eparts stock ledger regression checks passed.'
