-- Soft-delete service orders without removing operational or financial history.
-- Only company owners/admins may archive or restore an OS.
begin;

alter table public.service_orders
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by uuid references auth.users(id) on delete set null;

create index if not exists service_orders_company_active_received_idx
  on public.service_orders(company_id, received_at desc)
  where deleted_at is null;

create or replace function public.archive_company_service_order(p_company_id uuid, p_service_order_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if auth.uid() is null or not public.has_company_role(p_company_id, array['owner','admin']) then
    raise exception 'Somente o proprietário ou administrador pode excluir uma OS.';
  end if;

  update public.service_orders
     set deleted_at = now(), deleted_by = auth.uid(), updated_at = now()
   where id = p_service_order_id
     and company_id = p_company_id
     and deleted_at is null;

  if not found then
    raise exception 'OS não encontrada ou já está na lixeira.';
  end if;
end;
$$;

create or replace function public.restore_company_service_order(p_company_id uuid, p_service_order_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if auth.uid() is null or not public.has_company_role(p_company_id, array['owner','admin']) then
    raise exception 'Somente o proprietário ou administrador pode restaurar uma OS.';
  end if;

  update public.service_orders
     set deleted_at = null, deleted_by = null, updated_at = now()
   where id = p_service_order_id
     and company_id = p_company_id
     and deleted_at is not null;

  if not found then
    raise exception 'OS não encontrada na lixeira.';
  end if;
end;
$$;

revoke all on function public.archive_company_service_order(uuid,uuid) from public, anon;
revoke all on function public.restore_company_service_order(uuid,uuid) from public, anon;
grant execute on function public.archive_company_service_order(uuid,uuid) to authenticated;
grant execute on function public.restore_company_service_order(uuid,uuid) to authenticated;

commit;
