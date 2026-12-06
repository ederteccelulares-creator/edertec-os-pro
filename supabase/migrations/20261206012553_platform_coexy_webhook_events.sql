create table if not exists public.platform_coexy_webhook_events (
  id uuid primary key default gen_random_uuid(),
  webhook_id text not null unique,
  event_type text,
  payload jsonb not null,
  received_at timestamptz not null default now()
);
alter table public.platform_coexy_webhook_events enable row level security;
revoke all on public.platform_coexy_webhook_events from anon, authenticated;
grant all on public.platform_coexy_webhook_events to service_role;