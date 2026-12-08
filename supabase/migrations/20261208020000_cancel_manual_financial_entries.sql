create or replace function public.cancel_company_financial_entry(
  p_company_id uuid,
  p_entry_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_entry public.company_financial_entries%rowtype;
begin
  if auth.uid() is null
     or not public.has_company_role(p_company_id, array['owner','admin','manager','finance']::text[]) then
    raise exception 'Acesso não autorizado.';
  end if;

  select *
    into v_entry
    from public.company_financial_entries
   where id = p_entry_id
     and company_id = p_company_id
   for update;

  if not found then
    raise exception 'Lançamento não encontrado.';
  end if;

  if v_entry.status = 'cancelled' then
    raise exception 'Este lançamento já está cancelado.';
  end if;

  -- Registros originados de OS ou PDV devem ser corrigidos na origem.
  if v_entry.source_service_order_id is not null
     or v_entry.source_pos_sale_id is not null
     or v_entry.source_order_number is not null then
    raise exception 'Lançamentos originados de OS ou vendas não podem ser excluídos por aqui.';
  end if;

  -- Retira somente a movimentação financeira vinculada a este lançamento manual.
  -- A exclusão do movimento reverte automaticamente seu efeito no saldo da conta.
  delete from public.cash_transactions
   where company_id = p_company_id
     and financial_entry_id = p_entry_id;

  -- Mantém o lançamento cancelado para preservar o histórico e a auditoria.
  update public.company_financial_entries
     set status = 'cancelled',
         notes = concat_ws(E'\n', nullif(notes, ''),
           'Cancelado pelo usuário em ' || to_char(now(), 'DD/MM/YYYY HH24:MI') || '.'),
         updated_at = now()
   where id = p_entry_id
     and company_id = p_company_id;
end;
$function$;

revoke all on function public.cancel_company_financial_entry(uuid, uuid) from public;
grant execute on function public.cancel_company_financial_entry(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
