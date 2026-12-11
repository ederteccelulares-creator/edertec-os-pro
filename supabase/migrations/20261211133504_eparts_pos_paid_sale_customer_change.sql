-- EPARTS: troca auditável do cliente em venda PDV já paga.
-- Não altera itens, valores, pagamentos, comissão, repasses ou estoque.
create table if not exists public.eparts_sale_customer_events (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null references public.companies(id) on delete cascade,
 sale_id uuid not null,
 old_customer_id uuid,
 new_customer_id uuid,
 old_customer_name text,
 new_customer_name text,
 actor_user_id uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 foreign key(sale_id,company_id) references public.eparts_sales(id,company_id) on delete cascade
);
create index if not exists eparts_sale_customer_events_sale_date_idx
 on public.eparts_sale_customer_events(company_id,sale_id,created_at desc);
alter table public.eparts_sale_customer_events enable row level security;
drop policy if exists eparts_sale_customer_events_manager_read on public.eparts_sale_customer_events;
create policy eparts_sale_customer_events_manager_read
 on public.eparts_sale_customer_events for select to authenticated
 using(exists(select 1 from public.company_members m where m.company_id=eparts_sale_customer_events.company_id
  and m.user_id=auth.uid() and m.is_active=true and m.role in('owner','admin','manager')));
revoke all on public.eparts_sale_customer_events from public,anon;
grant select,insert on public.eparts_sale_customer_events to authenticated;
revoke update,delete on public.eparts_sale_customer_events from public,anon,authenticated;
drop policy if exists eparts_sale_customer_events_manager_insert on public.eparts_sale_customer_events;
create policy eparts_sale_customer_events_manager_insert
 on public.eparts_sale_customer_events for insert to authenticated
 with check(exists(select 1 from public.company_members m where m.company_id=eparts_sale_customer_events.company_id
  and m.user_id=auth.uid() and m.is_active=true and m.role in('owner','admin','manager')));

create or replace function public.eparts_change_paid_pos_sale_customer(
 p_company_id uuid,p_sale_id uuid,p_customer_id uuid default null
) returns void
language plpgsql security invoker set search_path=public
as $$
declare
 v_sale public.eparts_sales%rowtype;
 v_customer public.eparts_customers%rowtype;
 v_new_name text;
 v_new_email text;
 v_new_phone text;
 v_new_address jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.company_members m
  where m.company_id=p_company_id and m.user_id=auth.uid() and m.is_active=true and m.role in('owner','admin','manager'))
 then raise exception 'Sem permissão para alterar cliente de venda da EPARTS.'; end if;
 if p_company_id<>'336c5941-6f23-418e-968e-730442650d98'::uuid then raise exception 'Operação exclusiva da EPARTS.'; end if;
 select * into v_sale from public.eparts_sales
  where id=p_sale_id and company_id=p_company_id and source='pos' for update;
 if not found then raise exception 'Venda PDV não encontrada.'; end if;
 if v_sale.payment_status<>'paid' or v_sale.status='cancelled' then
  raise exception 'Só é permitido trocar o cliente de uma venda PDV paga e não cancelada.';
 end if;
 if p_customer_id is not null then
  select * into v_customer from public.eparts_customers
   where id=p_customer_id and company_id=p_company_id;
  if not found then raise exception 'Cliente não encontrado nesta empresa.'; end if;
  v_new_name:=v_customer.name;
  v_new_email:=v_customer.email;
  v_new_phone:=v_customer.phone;
  v_new_address:=coalesce(v_customer.address,'{}'::jsonb);
 else
  v_new_name:='Consumidor final';
  v_new_email:=null;
  v_new_phone:=null;
  v_new_address:='{}'::jsonb;
 end if;
 if v_sale.customer_id is not distinct from p_customer_id then
  raise exception 'Esta venda já está vinculada a esse cliente.';
 end if;
 insert into public.eparts_sale_customer_events(
  company_id,sale_id,old_customer_id,new_customer_id,old_customer_name,new_customer_name,actor_user_id
 ) values(
  p_company_id,p_sale_id,v_sale.customer_id,p_customer_id,v_sale.customer_name,v_new_name,auth.uid()
 );
 update public.eparts_sales set customer_id=p_customer_id,customer_name=v_new_name,
  customer_email=v_new_email,customer_phone=v_new_phone,customer_address=v_new_address,updated_at=now()
 where id=p_sale_id and company_id=p_company_id;
end;
$$;
revoke all on function public.eparts_change_paid_pos_sale_customer(uuid,uuid,uuid) from public,anon;
grant execute on function public.eparts_change_paid_pos_sale_customer(uuid,uuid,uuid) to authenticated;
