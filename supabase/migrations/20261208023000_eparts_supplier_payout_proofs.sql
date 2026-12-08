-- Comprovantes privados dos repasses de fornecedores EPARTS.
alter table public.eparts_supplier_payouts
  add column if not exists proof_path text;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values (
  'eparts-supplier-payout-proofs',
  'eparts-supplier-payout-proofs',
  false,
  8388608,
  array['application/pdf','image/jpeg','image/png','image/webp']
)
on conflict (id) do update set
  public=false,
  file_size_limit=8388608,
  allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "EPARTS admins upload payout proofs" on storage.objects;
create policy "EPARTS admins upload payout proofs"
on storage.objects for insert to authenticated
with check (
  bucket_id='eparts-supplier-payout-proofs'
  and exists (
    select 1 from public.company_members m
    where m.company_id=(storage.foldername(name))[1]::uuid
      and m.user_id=auth.uid() and m.is_active=true
      and m.role in ('owner','admin','manager')
  )
);

drop policy if exists "EPARTS admins read payout proofs" on storage.objects;
create policy "EPARTS admins read payout proofs"
on storage.objects for select to authenticated
using (
  bucket_id='eparts-supplier-payout-proofs'
  and exists (
    select 1 from public.company_members m
    where m.company_id=(storage.foldername(name))[1]::uuid
      and m.user_id=auth.uid() and m.is_active=true
      and m.role in ('owner','admin','manager')
  )
);

drop policy if exists "EPARTS suppliers read own payout proofs" on storage.objects;
create policy "EPARTS suppliers read own payout proofs"
on storage.objects for select to authenticated
using (
  bucket_id='eparts-supplier-payout-proofs'
  and exists (
    select 1
    from public.eparts_supplier_payouts p
    join public.eparts_suppliers s
      on s.id=p.supplier_id and s.company_id=p.company_id
    where p.company_id=(storage.foldername(name))[1]::uuid
      and s.id=(storage.foldername(name))[2]::uuid
      and s.user_id=auth.uid()
      and p.proof_path=name
  )
);

create or replace function public.eparts_set_supplier_payout_proof(
  p_company_id uuid,
  p_payout_id uuid,
  p_proof_path text
) returns void
language plpgsql
security definer
set search_path=public
as $$
declare
  v_payout public.eparts_supplier_payouts%rowtype;
begin
  if auth.uid() is null or not exists (
    select 1 from public.company_members m
    where m.company_id=p_company_id and m.user_id=auth.uid()
      and m.is_active=true and m.role in ('owner','admin','manager')
  ) then
    raise exception 'Sem permissão para anexar comprovantes de repasse.';
  end if;

  select * into v_payout
  from public.eparts_supplier_payouts
  where id=p_payout_id and company_id=p_company_id
  for update;

  if not found then raise exception 'Repasse não encontrado.'; end if;
  if p_proof_path is null or p_proof_path !~ (
    '^'||p_company_id::text||'/'||v_payout.supplier_id::text||'/[^/]+$'
  ) then
    raise exception 'Caminho do comprovante inválido.';
  end if;

  update public.eparts_supplier_payouts
  set proof_path=p_proof_path
  where id=p_payout_id and company_id=p_company_id;
end;
$$;

revoke all on function public.eparts_set_supplier_payout_proof(uuid,uuid,text) from public,anon;
grant execute on function public.eparts_set_supplier_payout_proof(uuid,uuid,text) to authenticated;
