-- Platform monitoring: company presence and public site visits.
-- Presence is written only by authenticated members of the company.
-- Monitoring data is readable only through an admin-checked RPC.

create table if not exists public.platform_company_presence (
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (company_id, user_id)
);

create index if not exists platform_company_presence_last_seen_idx
  on public.platform_company_presence (last_seen_at desc);

alter table public.platform_company_presence enable row level security;
revoke all on public.platform_company_presence from anon, authenticated;
grant all on public.platform_company_presence to service_role;

create table if not exists public.platform_site_visits (
  id bigint generated always as identity primary key,
  visitor_key uuid not null,
  user_id uuid references auth.users(id) on delete set null,
  path text not null default '/',
  visited_at timestamptz not null default now()
);

create index if not exists platform_site_visits_visited_at_idx
  on public.platform_site_visits (visited_at desc);
create index if not exists platform_site_visits_visitor_day_idx
  on public.platform_site_visits (visitor_key, visited_at desc);

alter table public.platform_site_visits enable row level security;
revoke all on public.platform_site_visits from anon, authenticated;
grant all on public.platform_site_visits to service_role;

create or replace function public.record_company_presence(p_company_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Authentication required.';
  end if;

  if not exists (
    select 1
    from public.company_members cm
    where cm.company_id = p_company_id
      and cm.user_id = v_user_id
      and cm.is_active = true
  ) then
    raise exception 'Active company membership required.';
  end if;

  insert into public.platform_company_presence(company_id, user_id, last_seen_at)
  values (p_company_id, v_user_id, now())
  on conflict (company_id, user_id)
  do update set last_seen_at = excluded.last_seen_at;
end;
$$;

revoke all on function public.record_company_presence(uuid) from public, anon;
grant execute on function public.record_company_presence(uuid) to authenticated;

create or replace function public.record_platform_site_visit(
  p_visitor_key uuid,
  p_path text default '/'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_visitor_key is null then
    raise exception 'Visitor session key is required.';
  end if;

  insert into public.platform_site_visits(visitor_key, user_id, path)
  values (
    p_visitor_key,
    auth.uid(),
    left(regexp_replace(coalesce(p_path, '/'), '[^a-zA-Z0-9/_?=&.-]', '', 'g'), 300)
  );
end;
$$;

revoke all on function public.record_platform_site_visit(uuid, text) from public;
grant execute on function public.record_platform_site_visit(uuid, text) to anon, authenticated;

create or replace function public.get_platform_monitoring()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
  v_day_start timestamptz := date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
begin
  if not public.is_platform_admin() then
    raise exception 'Platform administrator access required.';
  end if;

  with online_companies as (
    select
      p.company_id,
      count(distinct p.user_id)::integer as users_online,
      max(p.last_seen_at) as last_activity
    from public.platform_company_presence p
    where p.last_seen_at >= now() - interval '2 minutes'
    group by p.company_id
  )
  select jsonb_build_object(
    'companies_online', (select count(*)::integer from online_companies),
    'users_online', (select coalesce(sum(users_online), 0)::integer from online_companies),
    'companies', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'company_id', c.id,
          'company_name', c.name,
          'users_online', oc.users_online,
          'last_activity', oc.last_activity
        )
        order by oc.last_activity desc
      )
      from online_companies oc
      join public.companies c on c.id = oc.company_id
    ), '[]'::jsonb),
    'visits_today', (
      select count(*)::integer
      from public.platform_site_visits v
      where v.visited_at >= v_day_start
        and v.visited_at < v_day_start + interval '1 day'
    ),
    'sessions_today', (
      select count(distinct v.visitor_key)::integer
      from public.platform_site_visits v
      where v.visited_at >= v_day_start
        and v.visited_at < v_day_start + interval '1 day'
    ),
    'updated_at', now()
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.get_platform_monitoring() from public, anon;
grant execute on function public.get_platform_monitoring() to authenticated;

comment on table public.platform_company_presence is
  'Last activity heartbeat for authenticated users inside each company; online window is two minutes.';
comment on table public.platform_site_visits is
  'Anonymous site visit events with a random browser-session key; no IP or fingerprint is collected.';
