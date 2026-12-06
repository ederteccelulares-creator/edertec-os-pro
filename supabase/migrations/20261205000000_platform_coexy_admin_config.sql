-- Coexy global credentials and channel metadata for the Super Admin.
-- Secrets are stored in Supabase Vault; raw credentials are never exposed to clients.
create table if not exists public.platform_coexy_config (
  id boolean primary key default true check (id = true),
  api_key_secret_id uuid,
  channel_token_secret_id uuid,
  hmac_secret_id uuid,
  channel_id text,
  phone_number_id text,
  waba_id text,
  connect_url text,
  webhook_id text,
  webhook_url text,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);
alter table public.platform_coexy_config enable row level security;
revoke all on public.platform_coexy_config from anon, authenticated;
grant all on public.platform_coexy_config to service_role;

create or replace function public.get_platform_coexy_config_status()
returns jsonb language sql security definer set search_path = '' as $$
  select jsonb_build_object(
    'api_key_configured', api_key_secret_id is not null,
    'channel_token_configured', channel_token_secret_id is not null,
    'hmac_secret_configured', hmac_secret_id is not null,
    'channel_id', channel_id, 'phone_number_id', phone_number_id, 'waba_id', waba_id,
    'connect_url', connect_url, 'webhook_id', webhook_id, 'webhook_url', webhook_url,
    'updated_at', updated_at
  ) from public.platform_coexy_config where id = true
  union all
  select jsonb_build_object('api_key_configured',false,'channel_token_configured',false,'hmac_secret_configured',false)
  where not exists(select 1 from public.platform_coexy_config where id=true)
  limit 1;
$$;

create or replace function public.get_platform_coexy_secrets()
returns jsonb language sql security definer set search_path = '' as $$
  select jsonb_build_object(
    'api_key',(select ds.decrypted_secret from vault.decrypted_secrets ds where ds.id=c.api_key_secret_id),
    'channel_token',(select ds.decrypted_secret from vault.decrypted_secrets ds where ds.id=c.channel_token_secret_id),
    'hmac_secret',(select ds.decrypted_secret from vault.decrypted_secrets ds where ds.id=c.hmac_secret_id),
    'channel_id',c.channel_id,'phone_number_id',c.phone_number_id,'waba_id',c.waba_id,
    'connect_url',c.connect_url,'webhook_id',c.webhook_id,'webhook_url',c.webhook_url
  ) from public.platform_coexy_config c where c.id=true;
$$;

create or replace function public.save_platform_coexy_config(
  p_user_id uuid,p_api_key text,p_channel_token text,p_hmac_secret text,
  p_channel_id text,p_phone_number_id text,p_waba_id text,p_connect_url text,
  p_webhook_id text,p_webhook_url text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.platform_coexy_config%rowtype; v_api uuid; v_channel uuid; v_hmac uuid;
begin
  if not exists(select 1 from public.platform_admins where user_id=p_user_id) then raise exception 'Platform administrator required'; end if;
  select * into v from public.platform_coexy_config where id=true for update;
  v_api:=v.api_key_secret_id; v_channel:=v.channel_token_secret_id; v_hmac:=v.hmac_secret_id;
  if coalesce(trim(p_api_key),'')<>'' then
    if length(trim(p_api_key))<12 then raise exception 'Coexy API key inválida'; end if;
    if v_api is null then v_api:=vault.create_secret(trim(p_api_key),'coexy_api_key','Coexy Management API key');
    else perform vault.update_secret(v_api,trim(p_api_key),'coexy_api_key','Coexy Management API key'); end if;
  end if;
  if coalesce(trim(p_channel_token),'')<>'' then
    if length(trim(p_channel_token))<12 then raise exception 'Channel token inválido'; end if;
    if v_channel is null then v_channel:=vault.create_secret(trim(p_channel_token),'coexy_channel_token','Coexy channel token');
    else perform vault.update_secret(v_channel,trim(p_channel_token),'coexy_channel_token','Coexy channel token'); end if;
  end if;
  if coalesce(trim(p_hmac_secret),'')<>'' then
    if length(trim(p_hmac_secret))<12 then raise exception 'HMAC secret inválido'; end if;
    if v_hmac is null then v_hmac:=vault.create_secret(trim(p_hmac_secret),'coexy_hmac_secret','Coexy webhook HMAC secret');
    else perform vault.update_secret(v_hmac,trim(p_hmac_secret),'coexy_hmac_secret','Coexy webhook HMAC secret'); end if;
  end if;
  insert into public.platform_coexy_config(id,api_key_secret_id,channel_token_secret_id,hmac_secret_id,channel_id,phone_number_id,waba_id,connect_url,webhook_id,webhook_url,updated_by,updated_at)
  values(true,v_api,v_channel,v_hmac,nullif(trim(p_channel_id),''),nullif(trim(p_phone_number_id),''),nullif(trim(p_waba_id),''),nullif(trim(p_connect_url),''),nullif(trim(p_webhook_id),''),nullif(trim(p_webhook_url),''),p_user_id,now())
  on conflict(id) do update set
    api_key_secret_id=excluded.api_key_secret_id,channel_token_secret_id=excluded.channel_token_secret_id,hmac_secret_id=excluded.hmac_secret_id,
    channel_id=coalesce(excluded.channel_id,platform_coexy_config.channel_id),
    phone_number_id=coalesce(excluded.phone_number_id,platform_coexy_config.phone_number_id),
    waba_id=coalesce(excluded.waba_id,platform_coexy_config.waba_id),
    connect_url=coalesce(excluded.connect_url,platform_coexy_config.connect_url),
    webhook_id=coalesce(excluded.webhook_id,platform_coexy_config.webhook_id),
    webhook_url=coalesce(excluded.webhook_url,platform_coexy_config.webhook_url),
    updated_by=excluded.updated_by,updated_at=now();
  return jsonb_build_object('saved',true);
end;
$$;
revoke all on function public.get_platform_coexy_config_status() from public,anon,authenticated;
revoke all on function public.get_platform_coexy_secrets() from public,anon,authenticated;
revoke all on function public.save_platform_coexy_config(uuid,text,text,text,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.get_platform_coexy_config_status() to service_role;
grant execute on function public.get_platform_coexy_secrets() to service_role;
grant execute on function public.save_platform_coexy_config(uuid,text,text,text,text,text,text,text,text,text) to service_role;