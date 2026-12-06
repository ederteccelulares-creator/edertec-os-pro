-- Link each parts purchase to the financial account used for payment.
-- Existing purchases remain valid and keep a null account reference.
create unique index if not exists company_financial_accounts_id_company_uidx
  on public.company_financial_accounts(id, company_id);

alter table public.company_part_purchases
  add column if not exists financial_account_id uuid;

alter table public.company_part_purchases
  drop constraint if exists company_part_purchases_financial_account_company_fk;

alter table public.company_part_purchases
  add constraint company_part_purchases_financial_account_company_fk
  foreign key (financial_account_id, company_id)
  references public.company_financial_accounts(id, company_id)
  on delete restrict;

create index if not exists company_part_purchases_financial_account_idx
  on public.company_part_purchases(company_id, financial_account_id);
