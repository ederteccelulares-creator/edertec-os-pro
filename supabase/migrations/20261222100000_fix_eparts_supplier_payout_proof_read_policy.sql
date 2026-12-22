-- Corrige a política RLS de leitura dos comprovantes no portal do fornecedor.
-- A qualificação explícita de objects.name evita resolver "name" para eparts_suppliers.name.
drop policy if exists "EPARTS suppliers read own payout proofs" on storage.objects;
create policy "EPARTS suppliers read own payout proofs"
on storage.objects for select to authenticated
using (
  bucket_id = 'eparts-supplier-payout-proofs'
  and exists (
    select 1
    from public.eparts_supplier_payouts p
    join public.eparts_suppliers s
      on s.id = p.supplier_id
     and s.company_id = p.company_id
    where p.company_id = (storage.foldername(objects.name))[1]::uuid
      and s.id = (storage.foldername(objects.name))[2]::uuid
      and s.user_id = auth.uid()
      and p.proof_path = objects.name
  )
);
