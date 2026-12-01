-- Supplier payout requests. Requests reserve supplier balance until reviewed.
create table if not exists public.eparts_supplier_payment_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  supplier_id uuid not null,
  amount numeric(12,2) not null check (amount > 0),
  notes text,
  status text not null default 'pending'
    check (status in ('pending','approved','rejected','paid')),
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  admin_notes text,
  payout_id uuid,
  constraint eparts_supplier_payment_requests_supplier_fk
    foreign key (supplier_id,company_id)
    references public.eparts_suppliers(id,company_id) on delete restrict
);
create index if not exists eparts_supplier_payment_requests_company_status_idx
  on public.eparts_supplier_payment_requests(company_id,status,requested_at desc);
alter table public.eparts_supplier_payment_requests enable row level security;

drop policy if exists eparts_supplier_payment_requests_admin_read
  on public.eparts_supplier_payment_requests;
create policy eparts_supplier_payment_requests_admin_read
  on public.eparts_supplier_payment_requests for select to authenticated
  using (exists (
    select 1 from public.company_members m
    where m.company_id=eparts_supplier_payment_requests.company_id
      and m.user_id=auth.uid() and m.is_active=true
      and m.role in ('owner','admin','manager')
  ));

drop policy if exists eparts_supplier_payment_requests_admin_update
  on public.eparts_supplier_payment_requests;
create policy eparts_supplier_payment_requests_admin_update
  on public.eparts_supplier_payment_requests for update to authenticated
  using (exists (
    select 1 from public.company_members m
    where m.company_id=eparts_supplier_payment_requests.company_id
      and m.user_id=auth.uid() and m.is_active=true
      and m.role in ('owner','admin','manager')
  ))
  with check (exists (
    select 1 from public.company_members m
    where m.company_id=eparts_supplier_payment_requests.company_id
      and m.user_id=auth.uid() and m.is_active=true
      and m.role in ('owner','admin','manager')
  ));

drop policy if exists eparts_supplier_payment_requests_supplier_read
  on public.eparts_supplier_payment_requests;
create policy eparts_supplier_payment_requests_supplier_read
  on public.eparts_supplier_payment_requests for select to authenticated
  using (exists (
    select 1 from public.eparts_suppliers s
    where s.id=eparts_supplier_payment_requests.supplier_id
      and s.company_id=eparts_supplier_payment_requests.company_id
      and s.user_id=auth.uid() and s.is_active=true
  ));

grant select on table public.eparts_supplier_payment_requests to authenticated;

create or replace function public.eparts_request_supplier_payment(
  p_amount numeric,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path=public
as $function$
declare
  v_supplier public.eparts_suppliers%rowtype;
  v_eligible numeric(12,2);
  v_paid numeric(12,2);
  v_requested numeric(12,2);
  v_balance numeric(12,2);
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'É necessário estar autenticado.';
  end if;

  select * into v_supplier
  from public.eparts_suppliers
  where user_id=auth.uid() and is_active=true
  for update;
  if not found then
    raise exception 'Fornecedor ativo não encontrado para este acesso.';
  end if;
  if p_amount is null or p_amount<=0 then
    raise exception 'Informe um valor válido.';
  end if;

  select coalesce(sum(i.supplier_amount),0)::numeric(12,2) into v_eligible
  from public.eparts_sale_items i
  join public.eparts_sales o on o.id=i.sale_id and o.company_id=i.company_id
  where i.company_id=v_supplier.company_id
    and i.supplier_id=v_supplier.id
    and o.status<>'cancelled'
    and o.payment_status='paid';

  select coalesce(sum(amount),0)::numeric(12,2) into v_paid
  from public.eparts_supplier_payouts
  where company_id=v_supplier.company_id and supplier_id=v_supplier.id;

  select coalesce(sum(amount),0)::numeric(12,2) into v_requested
  from public.eparts_supplier_payment_requests
  where company_id=v_supplier.company_id and supplier_id=v_supplier.id
    and status in ('pending','approved');

  v_balance:=v_eligible-v_paid-v_requested;
  if p_amount>v_balance then
    raise exception 'O valor solicitado excede o saldo disponível após solicitações em aberto: R$ %.',
      to_char(greatest(v_balance,0),'FM999999990D00');
  end if;

  insert into public.eparts_supplier_payment_requests(company_id,supplier_id,amount,notes)
  values(v_supplier.company_id,v_supplier.id,round(p_amount,2),nullif(trim(coalesce(p_notes,'')),''))
  returning id into v_id;
  return v_id;
end;
$function$;

revoke all on function public.eparts_request_supplier_payment(numeric,text) from public;
grant execute on function public.eparts_request_supplier_payment(numeric,text) to authenticated;
