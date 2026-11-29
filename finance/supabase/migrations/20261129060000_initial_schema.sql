-- Edertec Finance: schema independente. Aplicar somente no projeto Supabase dedicado.
create table public.finance_companies (
 id uuid primary key default gen_random_uuid(),
 name text not null check (char_length(trim(name)) between 2 and 120),
 document text,
 created_by uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now()
);
create table public.finance_company_members (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null references public.finance_companies(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null default 'owner' check (role in ('owner','admin','member')),
 created_at timestamptz not null default now(),
 unique(company_id,user_id)
);
create table public.finance_accounts (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null references public.finance_companies(id) on delete cascade,
 name text not null,
 institution text not null default '',
 account_type text not null default 'checking' check (account_type in ('checking','savings','digital_wallet','cash','other')),
 opening_balance numeric(14,2) not null default 0,
 active boolean not null default true,
 created_at timestamptz not null default now()
);
create table public.finance_entries (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null references public.finance_companies(id) on delete cascade,
 account_id uuid references public.finance_accounts(id) on delete set null,
 entry_type text not null check (entry_type in ('income','expense')),
 category text not null default 'Geral',
 description text not null,
 amount numeric(14,2) not null check (amount > 0),
 occurred_on date not null default current_date,
 payment_method text not null default 'other',
 notes text,
 created_by uuid not null default auth.uid() references auth.users(id),
 created_at timestamptz not null default now()
);
create table public.finance_cards (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null references public.finance_companies(id) on delete cascade,
 name text not null,
 issuer text not null default '',
 last4 text check (last4 is null or last4 ~ '^[0-9]{4}$'),
 credit_limit numeric(14,2) not null default 0,
 closing_day smallint check (closing_day between 1 and 31),
 due_day smallint check (due_day between 1 and 31),
 active boolean not null default true,
 created_at timestamptz not null default now()
);
create table public.finance_card_purchases (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null references public.finance_companies(id) on delete cascade,
 card_id uuid not null references public.finance_cards(id) on delete cascade,
 description text not null,
 merchant text,
 purchase_date date not null default current_date,
 total_amount numeric(14,2) not null check (total_amount > 0),
 installments smallint not null default 1 check (installments between 1 and 48),
 created_by uuid not null default auth.uid() references auth.users(id),
 created_at timestamptz not null default now()
);
create index finance_company_members_user_idx on public.finance_company_members(user_id);
create index finance_accounts_company_idx on public.finance_accounts(company_id);
create index finance_entries_company_date_idx on public.finance_entries(company_id,occurred_on desc);
create index finance_cards_company_idx on public.finance_cards(company_id);
create index finance_card_purchases_company_date_idx on public.finance_card_purchases(company_id,purchase_date desc);
create or replace function public.finance_is_company_member(target_company_id uuid)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.finance_company_members m where m.company_id=target_company_id and m.user_id=auth.uid()) $$;
create or replace function public.finance_is_company_owner(target_company_id uuid)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.finance_company_members m where m.company_id=target_company_id and m.user_id=auth.uid() and m.role in ('owner','admin')) $$;
alter table public.finance_companies enable row level security;
alter table public.finance_company_members enable row level security;
alter table public.finance_accounts enable row level security;
alter table public.finance_entries enable row level security;
alter table public.finance_cards enable row level security;
alter table public.finance_card_purchases enable row level security;
create policy finance_companies_select on public.finance_companies for select to authenticated using (public.finance_is_company_member(id));
create policy finance_companies_insert on public.finance_companies for insert to authenticated with check (created_by=auth.uid());
create policy finance_companies_update on public.finance_companies for update to authenticated using (public.finance_is_company_owner(id)) with check (public.finance_is_company_owner(id));
create policy finance_members_select on public.finance_company_members for select to authenticated using (user_id=auth.uid() or public.finance_is_company_member(company_id));
create policy finance_members_insert on public.finance_company_members for insert to authenticated with check (user_id=auth.uid() and exists(select 1 from public.finance_companies c where c.id=company_id and c.created_by=auth.uid()));
create policy finance_accounts_all on public.finance_accounts for all to authenticated using (public.finance_is_company_member(company_id)) with check (public.finance_is_company_member(company_id));
create policy finance_entries_all on public.finance_entries for all to authenticated using (public.finance_is_company_member(company_id)) with check (public.finance_is_company_member(company_id) and created_by=auth.uid());
create policy finance_cards_all on public.finance_cards for all to authenticated using (public.finance_is_company_member(company_id)) with check (public.finance_is_company_member(company_id));
create policy finance_card_purchases_all on public.finance_card_purchases for all to authenticated using (public.finance_is_company_member(company_id)) with check (public.finance_is_company_member(company_id) and created_by=auth.uid());
grant select,insert,update on public.finance_companies to authenticated;
grant select,insert on public.finance_company_members to authenticated;
grant select,insert,update,delete on public.finance_accounts,public.finance_entries,public.finance_cards,public.finance_card_purchases to authenticated;
grant execute on function public.finance_is_company_member(uuid) to authenticated;
grant execute on function public.finance_is_company_owner(uuid) to authenticated;
create or replace function public.finance_validate_entry_account()
returns trigger language plpgsql security definer set search_path=public
as $$ begin
 if new.account_id is not null and not exists(select 1 from public.finance_accounts a where a.id=new.account_id and a.company_id=new.company_id) then raise exception 'A conta selecionada não pertence a esta empresa.'; end if;
 return new;
end $$;
create trigger finance_entry_account_tenant_guard before insert or update of company_id,account_id on public.finance_entries for each row execute function public.finance_validate_entry_account();
create or replace function public.finance_validate_card_purchase()
returns trigger language plpgsql security definer set search_path=public
as $$ begin
 if not exists(select 1 from public.finance_cards c where c.id=new.card_id and c.company_id=new.company_id) then raise exception 'O cartão selecionado não pertence a esta empresa.'; end if;
 return new;
end $$;
create trigger finance_card_purchase_tenant_guard before insert or update of company_id,card_id on public.finance_card_purchases for each row execute function public.finance_validate_card_purchase();
revoke all on function public.finance_is_company_member(uuid) from public,anon;
grant execute on function public.finance_is_company_member(uuid) to authenticated;
revoke all on function public.finance_is_company_owner(uuid) from public,anon;
grant execute on function public.finance_is_company_owner(uuid) to authenticated;
revoke all on function public.finance_validate_entry_account() from public,anon,authenticated;
revoke all on function public.finance_validate_card_purchase() from public,anon,authenticated;
