-- Global platform announcement banner controlled by Super Admin.
create table if not exists public.platform_announcements (
  id boolean primary key default true check (id = true),
  active boolean not null default false,
  notice_type text not null default 'maintenance' check (notice_type in ('maintenance','development','update')),
  title text not null default '',
  message text not null default '',
  ends_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
alter table public.platform_announcements enable row level security;
revoke all on public.platform_announcements from anon, authenticated;
grant select, insert, update on public.platform_announcements to service_role;

create or replace function public.get_active_platform_announcement()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case
    when a.active and (a.ends_at is null or a.ends_at > now())
      then jsonb_build_object(
        'active',a.active,'notice_type',a.notice_type,'title',a.title,
        'message',a.message,'ends_at',a.ends_at,'updated_at',a.updated_at
      )
    else null
  end
  from public.platform_announcements a
  where a.id = true
  limit 1;
$$;

create or replace function public.platform_save_announcement(
  p_active boolean,
  p_notice_type text,
  p_title text,
  p_message text,
  p_ends_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare saved public.platform_announcements;
begin
  if auth.uid() is null or not public.is_platform_admin() then
    raise exception 'Acesso exclusivo do Super Admin.';
  end if;
  if p_notice_type not in ('maintenance','development','update') then
    raise exception 'Tipo de comunicado inválido.';
  end if;
  if p_active and length(trim(coalesce(p_title,''))) < 3 then
    raise exception 'Informe um título com pelo menos 3 caracteres.';
  end if;
  if p_active and length(trim(coalesce(p_message,''))) < 5 then
    raise exception 'Informe uma mensagem com pelo menos 5 caracteres.';
  end if;
  if p_ends_at is not null and p_ends_at <= now() then
    raise exception 'A previsão de término deve estar no futuro.';
  end if;
  insert into public.platform_announcements(id,active,notice_type,title,message,ends_at,updated_at,updated_by)
  values(true,coalesce(p_active,false),p_notice_type,trim(coalesce(p_title,'')),trim(coalesce(p_message,'')),p_ends_at,now(),auth.uid())
  on conflict(id) do update set
    active=excluded.active,notice_type=excluded.notice_type,title=excluded.title,
    message=excluded.message,ends_at=excluded.ends_at,updated_at=now(),updated_by=auth.uid()
  returning * into saved;
  return jsonb_build_object('active',saved.active,'notice_type',saved.notice_type,'title',saved.title,
    'message',saved.message,'ends_at',saved.ends_at,'updated_at',saved.updated_at);
end;
$$;

revoke all on function public.get_active_platform_announcement() from public;
revoke all on function public.platform_save_announcement(boolean,text,text,text,timestamptz) from public;
grant execute on function public.get_active_platform_announcement() to authenticated;
grant execute on function public.platform_save_announcement(boolean,text,text,text,timestamptz) to authenticated;
