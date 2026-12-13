-- Vincula cada solicitação aprovada ao repasse efetivamente realizado.
alter table public.eparts_supplier_payment_requests
  add column if not exists payout_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.eparts_supplier_payment_requests'::regclass
      and conname='eparts_supplier_payment_requests_payout_id_fkey'
  ) then
    alter table public.eparts_supplier_payment_requests
      add constraint eparts_supplier_payment_requests_payout_id_fkey
      foreign key (payout_id) references public.eparts_supplier_payouts(id)
      on delete set null;
  end if;
end $$;

create unique index if not exists eparts_supplier_payment_requests_payout_id_uidx
  on public.eparts_supplier_payment_requests(payout_id)
  where payout_id is not null;

create or replace function public.eparts_pay_supplier_payment_request(
  p_company_id uuid,
  p_request_id uuid,
  p_payment_method text,
  p_reference text default null,
  p_notes text default null,
  p_proof_path text default null
) returns uuid
language plpgsql
security definer
set search_path=public
as $$
declare
  v_request public.eparts_supplier_payment_requests%rowtype;
  v_payout_id uuid;
begin
  if auth.uid() is null or not exists (
    select 1 from public.company_members m
    where m.company_id=p_company_id and m.user_id=auth.uid()
      and m.is_active=true and m.role in ('owner','admin','manager')
  ) then
    raise exception 'Sem permissão para registrar pagamento de solicitação.';
  end if;

  if p_payment_method not in ('pix','cash','transfer','bank_slip','card','other') then
    raise exception 'Forma de pagamento inválida.';
  end if;

  select * into v_request
  from public.eparts_supplier_payment_requests
  where id=p_request_id and company_id=p_company_id
  for update;

  if not found then raise exception 'Solicitação de pagamento não encontrada.'; end if;
  if v_request.status <> 'approved' then
    raise exception 'Somente solicitações aprovadas podem ser pagas.';
  end if;
  if v_request.payout_id is not null then
    raise exception 'Esta solicitação já possui um pagamento registrado.';
  end if;

  if p_proof_path is not null then
    if p_proof_path !~ (
      '^'||p_company_id::text||'/'||v_request.supplier_id::text||'/[^/]+$'
    ) then
      raise exception 'Caminho do comprovante inválido.';
    end if;
    if not exists (
      select 1 from storage.objects o
      where o.bucket_id='eparts-supplier-payout-proofs'
        and o.name=p_proof_path
    ) then
      raise exception 'Arquivo de comprovante não encontrado no armazenamento.';
    end if;
  end if;

  v_payout_id := public.eparts_register_supplier_payout(
    p_company_id,
    v_request.supplier_id,
    v_request.amount,
    p_payment_method,
    null,
    p_reference,
    p_notes
  );

  if p_proof_path is not null then
    perform public.eparts_set_supplier_payout_proof(
      p_company_id,
      v_payout_id,
      p_proof_path
    );
  end if;

  update public.eparts_supplier_payment_requests
  set status='paid',
      payout_id=v_payout_id,
      reviewed_at=now(),
      reviewed_by=auth.uid()
  where id=v_request.id and company_id=p_company_id;

  return v_payout_id;
end;
$$;

revoke all on function public.eparts_pay_supplier_payment_request(uuid,uuid,text,text,text,text) from public,anon;
grant execute on function public.eparts_pay_supplier_payment_request(uuid,uuid,text,text,text,text) to authenticated;
