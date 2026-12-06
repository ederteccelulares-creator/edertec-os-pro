-- Public sales page, lead capture and admin-only reporting.
create table if not exists public.platform_sales_page_settings (
  id boolean primary key default true check (id = true),
  is_published boolean not null default false,
  headline text not null default 'Sua assistência técnica em outro nível',
  subheadline text not null default 'Organize ordens de serviço, vendas, estoque e financeiro em um só lugar.',
  primary_cta text not null default 'Começar teste grátis',
  secondary_cta text not null default 'Conhecer recursos',
  trial_days integer not null default 3 check (trial_days between 0 and 30),
  updated_at timestamptz not null default now()
);
insert into public.platform_sales_page_settings(id) values (true) on conflict (id) do nothing;

create table if not exists public.platform_sales_page_leads (
  id bigint generated always as identity primary key,
  name text not null,
  email text not null,
  phone text not null,
  company_name text,
  message text,
  source text not null default 'sales-page',
  created_at timestamptz not null default now()
);
create index if not exists platform_sales_leads_created_idx on public.platform_sales_page_leads(created_at desc);
create table if not exists public.platform_sales_page_events (
  id bigint generated always as identity primary key,
  event_type text not null check (event_type in ('cta_click','plan_click')),
  plan_id uuid references public.subscription_plans(id) on delete set null,
  visitor_key uuid,
  created_at timestamptz not null default now()
);
create index if not exists platform_sales_events_created_idx on public.platform_sales_page_events(created_at desc);

alter table public.platform_sales_page_settings enable row level security;
alter table public.platform_sales_page_leads enable row level security;
alter table public.platform_sales_page_events enable row level security;
revoke all on public.platform_sales_page_settings, public.platform_sales_page_leads, public.platform_sales_page_events from anon, authenticated;
grant all on public.platform_sales_page_settings, public.platform_sales_page_leads, public.platform_sales_page_events to service_role;

create or replace function public.get_public_sales_page()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_result jsonb;
begin
 select jsonb_build_object(
   'settings', (select jsonb_build_object('headline',s.headline,'subheadline',s.subheadline,'primary_cta',s.primary_cta,'secondary_cta',s.secondary_cta,'trial_days',s.trial_days)
     from public.platform_sales_page_settings s where s.id=true and s.is_published=true),
   'plans', coalesce((select jsonb_agg(jsonb_build_object(
     'id',p.id,'name',p.name,'description',p.description,'price',p.price,'billing_interval',p.billing_interval,
     'max_branches',p.max_branches,'max_users',p.max_users
   ) order by p.price) from public.subscription_plans p where p.is_active=true),'[]'::jsonb)
 ) into v_result;
 return v_result;
end; $$;
revoke all on function public.get_public_sales_page() from public;
grant execute on function public.get_public_sales_page() to anon, authenticated;

create or replace function public.submit_sales_page_lead(
 p_name text, p_email text, p_phone text, p_company_name text default null, p_message text default null
) returns bigint language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
 if length(trim(coalesce(p_name,''))) not between 2 and 100 then raise exception 'Informe seu nome.'; end if;
 if length(trim(coalesce(p_email,''))) not between 5 and 254 or trim(p_email) !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$' then raise exception 'Informe um e-mail válido.'; end if;
 if length(regexp_replace(coalesce(p_phone,''),'[^0-9]','','g')) not between 10 and 13 then raise exception 'Informe um telefone válido.'; end if;
 if length(coalesce(p_company_name,'')) > 120 or length(coalesce(p_message,'')) > 1000 then raise exception 'Os campos excedem o limite permitido.'; end if;
 insert into public.platform_sales_page_leads(name,email,phone,company_name,message)
 values(trim(p_name),lower(trim(p_email)),trim(p_phone),nullif(trim(coalesce(p_company_name,'')),''),nullif(trim(coalesce(p_message,'')),''))
 returning id into v_id;
 return v_id;
end; $$;
revoke all on function public.submit_sales_page_lead(text,text,text,text,text) from public;
grant execute on function public.submit_sales_page_lead(text,text,text,text,text) to anon, authenticated;

create or replace function public.track_sales_page_event(p_event_type text, p_plan_id uuid default null, p_visitor_key uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
 if p_event_type not in ('cta_click','plan_click') then raise exception 'Invalid event.'; end if;
 if p_event_type='plan_click' and (p_plan_id is null or not exists(select 1 from public.subscription_plans where id=p_plan_id and is_active=true)) then raise exception 'Invalid plan.'; end if;
 insert into public.platform_sales_page_events(event_type,plan_id,visitor_key) values(p_event_type,p_plan_id,p_visitor_key);
end; $$;
revoke all on function public.track_sales_page_event(text,uuid,uuid) from public;
grant execute on function public.track_sales_page_event(text,uuid,uuid) to anon, authenticated;

create or replace function public.admin_get_sales_page()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_result jsonb;
begin
 if not public.is_platform_admin() then raise exception 'Platform administrator access required.'; end if;
 select jsonb_build_object(
  'settings',(select to_jsonb(s) from public.platform_sales_page_settings s where s.id=true),
  'leads',(select count(*)::integer from public.platform_sales_page_leads),
  'visits',(select count(*)::integer from public.platform_site_visits where path='/vendas'),
  'cta_clicks',(select count(*)::integer from public.platform_sales_page_events where event_type='cta_click'),
  'plan_clicks',(select count(*)::integer from public.platform_sales_page_events where event_type='plan_click'),
  'recent_leads',coalesce((select jsonb_agg(to_jsonb(l) order by l.created_at desc) from (select id,name,email,phone,company_name,message,created_at from public.platform_sales_page_leads order by created_at desc limit 100) l),'[]'::jsonb)
 ) into v_result;
 return v_result;
end; $$;
revoke all on function public.admin_get_sales_page() from public, anon;
grant execute on function public.admin_get_sales_page() to authenticated;

create or replace function public.admin_save_sales_page(
 p_is_published boolean, p_headline text, p_subheadline text,
 p_primary_cta text, p_secondary_cta text, p_trial_days integer
) returns void language plpgsql security definer set search_path = '' as $$
begin
 if not public.is_platform_admin() then raise exception 'Platform administrator access required.'; end if;
 if length(trim(coalesce(p_headline,''))) not between 5 and 120
   or length(trim(coalesce(p_subheadline,''))) not between 10 and 300
   or length(trim(coalesce(p_primary_cta,''))) not between 3 and 40
   or length(trim(coalesce(p_secondary_cta,''))) not between 3 and 40
   or p_trial_days not between 0 and 30 then raise exception 'Confira os campos da página.'; end if;
 update public.platform_sales_page_settings set is_published=p_is_published,headline=trim(p_headline),
 subheadline=trim(p_subheadline),primary_cta=trim(p_primary_cta),secondary_cta=trim(p_secondary_cta),
 trial_days=p_trial_days,updated_at=now() where id=true;
end; $$;
revoke all on function public.admin_save_sales_page(boolean,text,text,text,text,integer) from public, anon;
grant execute on function public.admin_save_sales_page(boolean,text,text,text,text,integer) to authenticated;
