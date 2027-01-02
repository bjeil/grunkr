-- Grunkr database schema (eget Postgres-skjema slik at flere apper kan dele Supabase-prosjekt).
-- Kjør dette skriptet i Supabase Dashboard -> SQL Editor (idempotent), eller via migrasjon.
-- Husk også å legge til «grunkr» under Project Settings -> API -> Exposed schemas.

create schema if not exists grunkr;

-- 1. Kategorier for budsjett (inntekter og utgifter)
create table if not exists grunkr.categories (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  kind text not null check (kind in ('income', 'expense')),
  color text not null default '#0f6e56',
  sort_order integer not null default 0,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

create index if not exists categories_user_id_idx on grunkr.categories(user_id);
create index if not exists categories_user_updated_idx on grunkr.categories(user_id, updated_at);

-- 2. Budsjettposter (faste gjentakende og engangs)
create table if not exists grunkr.budget_items (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('income', 'expense')),
  name text not null check (char_length(name) between 1 and 160),
  category_id uuid references grunkr.categories(id) on delete set null,
  amount numeric(12, 2) not null check (amount >= 0),
  recurrence text not null check (recurrence in ('recurring', 'one_time')),
  month text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  end_month text check (end_month is null or end_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  month_overrides jsonb not null default '{}'::jsonb,
  note text not null default '',
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  constraint budget_items_end_month_order_check check (end_month is null or end_month >= month)
);

create index if not exists budget_items_user_id_idx on grunkr.budget_items(user_id);
create index if not exists budget_items_user_updated_idx on grunkr.budget_items(user_id, updated_at);
create index if not exists budget_items_category_id_idx on grunkr.budget_items(category_id);
create index if not exists budget_items_user_month_idx on grunkr.budget_items(user_id, month);

-- 3. Lagrede lån og «hva hvis»-scenarioer
create table if not exists grunkr.loans (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  loan_type text not null check (loan_type in ('annuity', 'serial')),
  principal numeric(14, 2) not null check (principal > 0),
  annual_rate numeric(6, 3) not null check (annual_rate >= 0 and annual_rate <= 100),
  term_years numeric(5, 2) not null check (term_years > 0 and term_years <= 60),
  payments_per_year integer not null check (payments_per_year in (1, 2, 4, 12)),
  term_fee numeric(10, 2) not null default 0 check (term_fee >= 0),
  start_month text not null check (start_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  extra_payment numeric(12, 2) not null default 0 check (extra_payment >= 0),
  lump_sum_amount numeric(14, 2) not null default 0 check (lump_sum_amount >= 0),
  lump_sum_term integer not null default 1 check (lump_sum_term >= 1),
  rate_delta numeric(5, 3) not null default 0,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

create index if not exists loans_user_id_idx on grunkr.loans(user_id);
create index if not exists loans_user_updated_idx on grunkr.loans(user_id, updated_at);

-- 4. Sparemål
create table if not exists grunkr.savings_goals (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  target_amount numeric(14, 2) not null check (target_amount > 0),
  current_amount numeric(14, 2) not null default 0 check (current_amount >= 0),
  monthly_contribution numeric(12, 2) not null default 0 check (monthly_contribution >= 0),
  target_date date,
  color text not null default '#0f6e56',
  note text not null default '',
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

create index if not exists savings_goals_user_id_idx on grunkr.savings_goals(user_id);
create index if not exists savings_goals_user_updated_idx on grunkr.savings_goals(user_id, updated_at);

-- 5. Nettoformue-poster (eiendeler og gjeld)
create table if not exists grunkr.net_worth_items (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('asset', 'liability')),
  category text not null check (char_length(category) between 1 and 80),
  name text not null check (char_length(name) between 1 and 120),
  amount numeric(14, 2) not null default 0 check (amount >= 0),
  note text not null default '',
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

create index if not exists net_worth_items_user_id_idx on grunkr.net_worth_items(user_id);
create index if not exists net_worth_items_user_updated_idx on grunkr.net_worth_items(user_id, updated_at);

-- 6. Historiske månedspunkter for nettoformue
create table if not exists grunkr.net_worth_snapshots (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  month text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  total_assets numeric(14, 2) not null check (total_assets >= 0),
  total_liabilities numeric(14, 2) not null check (total_liabilities >= 0),
  net_worth numeric(14, 2) not null,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

create index if not exists net_worth_snapshots_user_id_idx on grunkr.net_worth_snapshots(user_id);
create index if not exists net_worth_snapshots_user_updated_idx on grunkr.net_worth_snapshots(user_id, updated_at);
create index if not exists net_worth_snapshots_user_month_idx on grunkr.net_worth_snapshots(user_id, month);

-- Server-side last-write-wins beskyttelse (SECURITY INVOKER, låst search_path)
create or replace function grunkr.enforce_lww_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.updated_at < old.updated_at then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists categories_lww_guard on grunkr.categories;
create trigger categories_lww_guard
  before update on grunkr.categories
  for each row execute function grunkr.enforce_lww_updated_at();

drop trigger if exists budget_items_lww_guard on grunkr.budget_items;
create trigger budget_items_lww_guard
  before update on grunkr.budget_items
  for each row execute function grunkr.enforce_lww_updated_at();

drop trigger if exists loans_lww_guard on grunkr.loans;
create trigger loans_lww_guard
  before update on grunkr.loans
  for each row execute function grunkr.enforce_lww_updated_at();

drop trigger if exists savings_goals_lww_guard on grunkr.savings_goals;
create trigger savings_goals_lww_guard
  before update on grunkr.savings_goals
  for each row execute function grunkr.enforce_lww_updated_at();

drop trigger if exists net_worth_items_lww_guard on grunkr.net_worth_items;
create trigger net_worth_items_lww_guard
  before update on grunkr.net_worth_items
  for each row execute function grunkr.enforce_lww_updated_at();

drop trigger if exists net_worth_snapshots_lww_guard on grunkr.net_worth_snapshots;
create trigger net_worth_snapshots_lww_guard
  before update on grunkr.net_worth_snapshots
  for each row execute function grunkr.enforce_lww_updated_at();

-- Tilganger (minste privilegium: ingen tilgang for public/anon)
revoke all on schema grunkr from public;
revoke usage on schema grunkr from anon;
grant usage on schema grunkr to authenticated;
grant select, insert, update, delete on all tables in schema grunkr to authenticated;
alter default privileges in schema grunkr
  grant select, insert, update, delete on tables to authenticated;

-- Row Level Security (eier-policyer med initPlan-caching av auth.uid())
alter table grunkr.categories enable row level security;
alter table grunkr.budget_items enable row level security;
alter table grunkr.loans enable row level security;
alter table grunkr.savings_goals enable row level security;
alter table grunkr.net_worth_items enable row level security;
alter table grunkr.net_worth_snapshots enable row level security;

-- categories
drop policy if exists categories_select_own on grunkr.categories;
drop policy if exists categories_insert_own on grunkr.categories;
drop policy if exists categories_update_own on grunkr.categories;
drop policy if exists categories_delete_own on grunkr.categories;

create policy categories_select_own on grunkr.categories
  for select to authenticated using (user_id = (select auth.uid()));
create policy categories_insert_own on grunkr.categories
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy categories_update_own on grunkr.categories
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy categories_delete_own on grunkr.categories
  for delete to authenticated using (user_id = (select auth.uid()));

-- budget_items
drop policy if exists budget_items_select_own on grunkr.budget_items;
drop policy if exists budget_items_insert_own on grunkr.budget_items;
drop policy if exists budget_items_update_own on grunkr.budget_items;
drop policy if exists budget_items_delete_own on grunkr.budget_items;

create policy budget_items_select_own on grunkr.budget_items
  for select to authenticated using (user_id = (select auth.uid()));
create policy budget_items_insert_own on grunkr.budget_items
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy budget_items_update_own on grunkr.budget_items
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy budget_items_delete_own on grunkr.budget_items
  for delete to authenticated using (user_id = (select auth.uid()));

-- loans
drop policy if exists loans_select_own on grunkr.loans;
drop policy if exists loans_insert_own on grunkr.loans;
drop policy if exists loans_update_own on grunkr.loans;
drop policy if exists loans_delete_own on grunkr.loans;

create policy loans_select_own on grunkr.loans
  for select to authenticated using (user_id = (select auth.uid()));
create policy loans_insert_own on grunkr.loans
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy loans_update_own on grunkr.loans
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy loans_delete_own on grunkr.loans
  for delete to authenticated using (user_id = (select auth.uid()));

-- savings_goals
drop policy if exists savings_goals_select_own on grunkr.savings_goals;
drop policy if exists savings_goals_insert_own on grunkr.savings_goals;
drop policy if exists savings_goals_update_own on grunkr.savings_goals;
drop policy if exists savings_goals_delete_own on grunkr.savings_goals;

create policy savings_goals_select_own on grunkr.savings_goals
  for select to authenticated using (user_id = (select auth.uid()));
create policy savings_goals_insert_own on grunkr.savings_goals
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy savings_goals_update_own on grunkr.savings_goals
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy savings_goals_delete_own on grunkr.savings_goals
  for delete to authenticated using (user_id = (select auth.uid()));

-- net_worth_items
drop policy if exists net_worth_items_select_own on grunkr.net_worth_items;
drop policy if exists net_worth_items_insert_own on grunkr.net_worth_items;
drop policy if exists net_worth_items_update_own on grunkr.net_worth_items;
drop policy if exists net_worth_items_delete_own on grunkr.net_worth_items;

create policy net_worth_items_select_own on grunkr.net_worth_items
  for select to authenticated using (user_id = (select auth.uid()));
create policy net_worth_items_insert_own on grunkr.net_worth_items
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy net_worth_items_update_own on grunkr.net_worth_items
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy net_worth_items_delete_own on grunkr.net_worth_items
  for delete to authenticated using (user_id = (select auth.uid()));

-- net_worth_snapshots
drop policy if exists net_worth_snapshots_select_own on grunkr.net_worth_snapshots;
drop policy if exists net_worth_snapshots_insert_own on grunkr.net_worth_snapshots;
drop policy if exists net_worth_snapshots_update_own on grunkr.net_worth_snapshots;
drop policy if exists net_worth_snapshots_delete_own on grunkr.net_worth_snapshots;

create policy net_worth_snapshots_select_own on grunkr.net_worth_snapshots
  for select to authenticated using (user_id = (select auth.uid()));
create policy net_worth_snapshots_insert_own on grunkr.net_worth_snapshots
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy net_worth_snapshots_update_own on grunkr.net_worth_snapshots
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy net_worth_snapshots_delete_own on grunkr.net_worth_snapshots
  for delete to authenticated using (user_id = (select auth.uid()));

-- 7. Personer (brukes både i Shared accounts og for personlige budsjetter)
create table if not exists grunkr.people (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  ownership_share numeric(10, 4) not null default 0 check (ownership_share >= 0),
  color text not null default '#0f6e56',
  included_shared_account_ids jsonb not null default '[]'::jsonb,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

create index if not exists people_user_id_idx on grunkr.people(user_id);
create index if not exists people_user_updated_idx on grunkr.people(user_id, updated_at);

-- 8. Felleskontoer (Shared accounts)
create table if not exists grunkr.shared_accounts (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '',
  sort_order integer not null default 0,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

create index if not exists shared_accounts_user_id_idx on grunkr.shared_accounts(user_id);
create index if not exists shared_accounts_user_updated_idx on grunkr.shared_accounts(user_id, updated_at);

-- 9. Gjentakende fellesutgifter (støtter også negative justeringer/skattefordel)
create table if not exists grunkr.shared_expenses (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  account_id uuid not null references grunkr.shared_accounts(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  group_label text not null default '',
  amount numeric(12, 2) not null default 0,
  split_type text not null check (split_type in ('even', 'ownership', 'percentage', 'absolute')),
  participant_ids jsonb not null default '[]'::jsonb,
  split_shares jsonb not null default '{}'::jsonb,
  note text not null default '',
  sort_order integer not null default 0,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

create index if not exists shared_expenses_user_id_idx on grunkr.shared_expenses(user_id);
create index if not exists shared_expenses_user_updated_idx on grunkr.shared_expenses(user_id, updated_at);
create index if not exists shared_expenses_account_id_idx on grunkr.shared_expenses(account_id);

-- Koble personlige budsjettposter til person
alter table grunkr.budget_items
  add column if not exists person_id uuid references grunkr.people(id) on delete set null;
create index if not exists budget_items_person_id_idx on grunkr.budget_items(person_id);

-- LWW-triggere for nye tabeller
drop trigger if exists people_lww_guard on grunkr.people;
create trigger people_lww_guard
  before update on grunkr.people
  for each row execute function grunkr.enforce_lww_updated_at();

drop trigger if exists shared_accounts_lww_guard on grunkr.shared_accounts;
create trigger shared_accounts_lww_guard
  before update on grunkr.shared_accounts
  for each row execute function grunkr.enforce_lww_updated_at();

drop trigger if exists shared_expenses_lww_guard on grunkr.shared_expenses;
create trigger shared_expenses_lww_guard
  before update on grunkr.shared_expenses
  for each row execute function grunkr.enforce_lww_updated_at();

grant select, insert, update, delete on all tables in schema grunkr to authenticated;

alter table grunkr.people enable row level security;
alter table grunkr.shared_accounts enable row level security;
alter table grunkr.shared_expenses enable row level security;

-- people policies
drop policy if exists people_select_own on grunkr.people;
drop policy if exists people_insert_own on grunkr.people;
drop policy if exists people_update_own on grunkr.people;
drop policy if exists people_delete_own on grunkr.people;

create policy people_select_own on grunkr.people
  for select to authenticated using (user_id = (select auth.uid()));
create policy people_insert_own on grunkr.people
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy people_update_own on grunkr.people
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy people_delete_own on grunkr.people
  for delete to authenticated using (user_id = (select auth.uid()));

-- shared_accounts policies
drop policy if exists shared_accounts_select_own on grunkr.shared_accounts;
drop policy if exists shared_accounts_insert_own on grunkr.shared_accounts;
drop policy if exists shared_accounts_update_own on grunkr.shared_accounts;
drop policy if exists shared_accounts_delete_own on grunkr.shared_accounts;

create policy shared_accounts_select_own on grunkr.shared_accounts
  for select to authenticated using (user_id = (select auth.uid()));
create policy shared_accounts_insert_own on grunkr.shared_accounts
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy shared_accounts_update_own on grunkr.shared_accounts
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy shared_accounts_delete_own on grunkr.shared_accounts
  for delete to authenticated using (user_id = (select auth.uid()));

-- shared_expenses policies
drop policy if exists shared_expenses_select_own on grunkr.shared_expenses;
drop policy if exists shared_expenses_insert_own on grunkr.shared_expenses;
drop policy if exists shared_expenses_update_own on grunkr.shared_expenses;
drop policy if exists shared_expenses_delete_own on grunkr.shared_expenses;

create policy shared_expenses_select_own on grunkr.shared_expenses
  for select to authenticated using (user_id = (select auth.uid()));
create policy shared_expenses_insert_own on grunkr.shared_expenses
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy shared_expenses_update_own on grunkr.shared_expenses
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy shared_expenses_delete_own on grunkr.shared_expenses
  for delete to authenticated using (user_id = (select auth.uid()));

-- 10. Versjonskontroll for budsjett og Felles kontoer (utkast, produksjon og arkiverte versjoner)
create table if not exists grunkr.plan_versions (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  version_number integer not null check (version_number >= 1),
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '',
  status text not null check (status in ('production', 'draft', 'archived')),
  snapshot jsonb not null default '{}'::jsonb,
  parent_version_id uuid references grunkr.plan_versions(id) on delete set null,
  published_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

create index if not exists plan_versions_user_id_idx on grunkr.plan_versions(user_id);
create index if not exists plan_versions_user_updated_idx on grunkr.plan_versions(user_id, updated_at);
create index if not exists plan_versions_parent_version_id_idx on grunkr.plan_versions(parent_version_id);

drop trigger if exists plan_versions_lww_guard on grunkr.plan_versions;
create trigger plan_versions_lww_guard
  before update on grunkr.plan_versions
  for each row execute function grunkr.enforce_lww_updated_at();

grant select, insert, update, delete on table grunkr.plan_versions to authenticated;

alter table grunkr.plan_versions enable row level security;

drop policy if exists plan_versions_select_own on grunkr.plan_versions;
drop policy if exists plan_versions_insert_own on grunkr.plan_versions;
drop policy if exists plan_versions_update_own on grunkr.plan_versions;
drop policy if exists plan_versions_delete_own on grunkr.plan_versions;

create policy plan_versions_select_own on grunkr.plan_versions
  for select to authenticated using (user_id = (select auth.uid()));
create policy plan_versions_insert_own on grunkr.plan_versions
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy plan_versions_update_own on grunkr.plan_versions
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy plan_versions_delete_own on grunkr.plan_versions
  for delete to authenticated using (user_id = (select auth.uid()));
