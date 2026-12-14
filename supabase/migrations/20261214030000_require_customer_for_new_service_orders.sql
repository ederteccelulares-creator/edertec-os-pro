-- Prevent new service orders from being inserted without a selected customer.
-- Existing service orders are intentionally left unchanged.
CREATE OR REPLACE FUNCTION public.require_customer_for_new_service_order()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.customer_id IS NULL THEN
    RAISE EXCEPTION 'Selecione um cliente antes de criar a ordem de serviço.'
      USING ERRCODE = '23502';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS service_orders_require_customer_on_insert ON public.service_orders;
CREATE TRIGGER service_orders_require_customer_on_insert
BEFORE INSERT ON public.service_orders
FOR EACH ROW
EXECUTE FUNCTION public.require_customer_for_new_service_order();

REVOKE ALL ON FUNCTION public.require_customer_for_new_service_order() FROM PUBLIC, anon, authenticated;
