-- Edertec OS Pro reseller program: applications tied to existing authenticated users.
-- This migration is additive and does not modify company membership, billing, or Eparts data.

create table if not exists public.platform_reseller_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending','approved','rejected','suspended')),
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists platform_reseller_applications_status_requested_idx
  on public.platform_reseller_applications(status, requested_at desc);

alter table public.platform_reseller_applications enable row level security;
revoke all on table public.platform_reseller_applications from anon, authenticated;
grant all on table public.platform_reseller_applications to service_role;

create or replace function public.request_reseller_access()
returns table(application_id uuid, application_status text, requested_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_row public.platform_reseller_applications;
begin
  if v_user_id is null then
    raise exception 'Authentication required.';
  end if;

  insert into public.platform_reseller_applications(user_id, status, requested_at, reviewed_at, reviewed_by, review_note, updated_at)
  values(v_user_id, 'pending', now(), null, null, null, now())
  on conflict (user_id) do update
    set status = 'pending',
        requested_at = now(),
        reviewed_at = null,
        reviewed_by = null,
        review_note = null,
        updated_at = now()
    where public.platform_reseller_applications.status = 'rejected'
  returning * into v_row;

  if not found then
    select * into v_row
    from public.platform_reseller_applications
    where user_id = v_user_id;
  end if;

  return query select v_row.id, v_row.status, v_row.requested_at;
end;
$$;

create or replace function public.get_my_reseller_status()
returns table(application_id uuid, application_status text, requested_at timestamptz, reviewed_at timestamptz, review_note text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.status, r.requested_at, r.reviewed_at, r.review_note
  from public.platform_reseller_applications r
  where r.user_id = (select auth.uid());
$$;

create or replace function public.platform_list_reseller_applications()
returns table(
  application_id uuid,
  user_id uuid,
  user_email text,
  user_name text,
  application_status text,
  requested_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid,
  review_note text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_platform_admin() then
    raise exception 'Platform administrator access required.';
  end if;

  return query
  select r.id, r.user_id, u.email,
    coalesce(nullif(trim(u.raw_user_meta_data->>'full_name'), ''), nullif(split_part(coalesce(u.email,''),'@',1),''), 'Usuário'),
    r.status, r.requested_at, r.reviewed_at, r.reviewed_by, r.review_note
  from public.platform_reseller_applications r
  join auth.users u on u.id = r.user_id
  order by case r.status when 'pending' then 0 when 'approved' then 1 when 'rejected' then 2 else 3 end,
           r.requested_at desc;
end;
$$;

create or replace function public.platform_review_reseller_application(
  p_application_id uuid,
  p_status text,
  p_review_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_platform_admin() then
    raise exception 'Platform administrator access required.';
  end if;
  if p_status not in ('approved','rejected','suspended') then
    raise exception 'Invalid reseller application status.';
  end if;

  update public.platform_reseller_applications
  set status = p_status,
      reviewed_at = now(),
      reviewed_by = auth.uid(),
      review_note = nullif(left(trim(coalesce(p_review_note,'')),1000),''),
      updated_at = now()
  where id = p_application_id
    and (status = 'pending' or (status = 'approved' and p_status = 'suspended'));

  if not found then
    raise exception 'Application not found or transition not allowed.';
  end if;
end;
$$;

revoke all on function public.request_reseller_access() from public, anon;
revoke all on function public.get_my_reseller_status() from public, anon;
revoke all on function public.platform_list_reseller_applications() from public, anon;
revoke all on function public.platform_review_reseller_application(uuid,text,text) from public, anon;
grant execute on function public.request_reseller_access() to authenticated;
grant execute on function public.get_my_reseller_status() to authenticated;
grant execute on function public.platform_list_reseller_applications() to authenticated;
grant execute on function public.platform_review_reseller_application(uuid,text,text) to authenticated;

comment on table public.platform_reseller_applications is
  'Reseller program applications tied to existing Edertec OS Pro auth.users; access is mediated by security-definer RPCs.';
