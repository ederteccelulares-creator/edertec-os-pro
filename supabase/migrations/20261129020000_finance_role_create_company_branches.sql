-- Permite ao perfil Financeiro cadastrar filiais da própria empresa.
-- O acesso fica limitado a INSERT; não concede edição, exclusão nem leitura de dados operacionais.
drop policy if exists "Finance users can create company branches" on public.branches;
create policy "Finance users can create company branches"
on public.branches
for insert
to authenticated
with check (
  public.has_company_role(company_id, array['owner','admin','manager','finance']::text[])
);
