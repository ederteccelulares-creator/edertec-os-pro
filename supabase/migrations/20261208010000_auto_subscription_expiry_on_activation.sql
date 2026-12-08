-- Always derive an expiry for time-limited subscriptions created or changed by Super Admin.
-- A 3-day trial uses trial_ends_at; lifetime plans are explicitly non-expiring.
create or replace function public.admin_set_company_subscription(
  p_company_id uuid,
  p_plan_id uuid,
  p_status text,
  p_starts_at timestamptz,
  p_ends_at timestamptz default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_interval text;
  v_effective_end timestamptz;
begin
  if not public.is_platform_admin() then
    raise exception 'Acesso negado: somente Super Admin pode alterar assinaturas.';
  end if;
  if p_status not in ('trial','active','past_due','cancelled','expired') then
    raise exception 'Status de assinatura inválido.';
  end if;
  if p_company_id is null or p_plan_id is null or p_starts_at is null then
    raise exception 'Empresa, plano e início da assinatura são obrigatórios.';
  end if;
  if not exists(select 1 from public.companies where id=p_company_id) then
    raise exception 'Empresa não encontrada.';
  end if;

  select billing_interval into v_interval
    from public.subscription_plans where id=p_plan_id;
  if not found then raise exception 'Plano não encontrado.'; end if;

  v_effective_end := coalesce(
    p_ends_at,
    case
      when p_status='trial' then p_starts_at + interval '3 days'
      when v_interval='monthly' then p_starts_at + interval '1 month'
      when v_interval='six_months' then p_starts_at + interval '6 months'
      when v_interval='yearly' then p_starts_at + interval '1 year'
      when v_interval='lifetime' then null::timestamptz
      else null::timestamptz
    end
  );

  if v_interval <> 'lifetime' and v_effective_end is null then
    raise exception 'Não foi possível calcular o vencimento deste plano.';
  end if;
  if v_effective_end is not null and v_effective_end <= p_starts_at then
    raise exception 'O vencimento deve ser posterior à ativação.';
  end if;

  select id into v_id from public.company_subscriptions
   where company_id=p_company_id order by created_at desc,id desc limit 1;
  if v_id is null then
    insert into public.company_subscriptions(company_id,plan_id,status,starts_at,ends_at,trial_ends_at)
    values(p_company_id,p_plan_id,p_status,p_starts_at,v_effective_end,
      case when p_status='trial' then v_effective_end else null end)
    returning id into v_id;
  else
    update public.company_subscriptions
       set plan_id=p_plan_id,status=p_status,starts_at=p_starts_at,ends_at=v_effective_end,
           trial_ends_at=case when p_status='trial' then v_effective_end else null end
     where id=v_id;
  end if;
  return v_id;
end;
$$;

revoke all on function public.admin_set_company_subscription(uuid,uuid,text,timestamptz,timestamptz) from public,anon;
grant execute on function public.admin_set_company_subscription(uuid,uuid,text,timestamptz,timestamptz) to authenticated;
