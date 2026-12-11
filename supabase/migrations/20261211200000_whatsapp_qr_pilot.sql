-- WhatsApp Web QR pilot: isolated schema only; no credentials or QR payloads in Postgres.
-- Apply only after review in a dedicated test environment.
create table if not exists public.whatsapp_qr_pilot_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.whatsapp_qr_pilot_admins enable row level security;

create table if not exists public.whatsapp_qr_pilot_session (
  singleton boolean primary key default true check (singleton),
  status text not null default 'disconnected'
    check (status in ('disconnected','connecting','qr_pending','connected','paused','error')),
  phone_number_masked text,
  last_connected_at timestamptz,
  last_error_code text,
  updated_at timestamptz not null default now()
);
alter table public.whatsapp_qr_pilot_session enable row level security;
insert into public.whatsapp_qr_pilot_session(singleton,status)
values (true,'disconnected') on conflict (singleton) do nothing;

create table if not exists public.whatsapp_qr_message_outbox (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  service_order_id uuid not null references public.service_orders(id) on delete cascade,
  event_key text not null check (event_key in (
    'received','awaiting_approval','approved','declined','waiting_part',
    'in_repair','ready_for_pickup','delivered'
  )),
  destination_phone text not null,
  message_body text not null,
  idempotency_key uuid not null,
  status text not null default 'queued'
    check (status in ('queued','processing','sent','failed','cancelled')),
  attempts integer not null default 0 check (attempts >= 0),
  provider_message_id text,
  error_code text,
  requested_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (company_id,idempotency_key)
);
create index if not exists whatsapp_qr_outbox_status_created_idx
  on public.whatsapp_qr_message_outbox(status,created_at);
create index if not exists whatsapp_qr_outbox_company_created_idx
  on public.whatsapp_qr_message_outbox(company_id,created_at desc);
alter table public.whatsapp_qr_message_outbox enable row level security;

-- Users may only read their own company's delivery history. Inserts and status changes
-- are reserved for the authenticated Edge Function/service role.
drop policy if exists "Company members read own WhatsApp pilot messages"
  on public.whatsapp_qr_message_outbox;
create policy "Company members read own WhatsApp pilot messages"
  on public.whatsapp_qr_message_outbox for select to authenticated
  using (public.is_company_operational_member(company_id));

-- Validate the OS/company pair server-side even when the service role inserts.
create or replace function public.validate_whatsapp_qr_pilot_order()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if not exists (
    select 1 from public.service_orders so
    where so.id = new.service_order_id and so.company_id = new.company_id
  ) then
    raise exception 'service_order_company_mismatch' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_validate_whatsapp_qr_pilot_order
  on public.whatsapp_qr_message_outbox;
create trigger trg_validate_whatsapp_qr_pilot_order
before insert or update of company_id,service_order_id
on public.whatsapp_qr_message_outbox
for each row execute function public.validate_whatsapp_qr_pilot_order();

revoke all on public.whatsapp_qr_pilot_admins from anon, authenticated;
revoke all on public.whatsapp_qr_pilot_session from anon, authenticated;
revoke insert, update, delete on public.whatsapp_qr_message_outbox from anon, authenticated;
grant select on public.whatsapp_qr_message_outbox to authenticated;

-- Explicit pilot allowlist: only the previously authorized owner account.
insert into public.whatsapp_qr_pilot_admins(user_id,is_active)
values ('edb2618b-912a-4e21-be1d-2fc694ec5c93', true)
on conflict (user_id) do update set is_active = excluded.is_active;
