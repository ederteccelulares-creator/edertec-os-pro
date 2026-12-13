-- Store the customer's device unlock credential on the service order.
-- Access remains governed by the existing service_orders RLS policies.
alter table public.service_orders
  add column if not exists device_unlock_code text;

comment on column public.service_orders.device_unlock_code is
  'Customer-authorized device unlock PIN or pattern notation. Remove after service completion.';