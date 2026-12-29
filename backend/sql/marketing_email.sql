-- Marketing send log. Run in the Supabase SQL editor.
-- Your inspect already showed marketing_email_sends is null, so the table is not there yet.
-- Do not mark existing accounts as opted in. Missing email_prefs.marketing means not opted out.

-- 1) Inspect
select to_regclass('public.marketing_email_sends') as marketing_email_sends;

select c.conname, c.contype, pg_get_constraintdef(c.oid) as definition
from pg_constraint c
where c.conrelid = 'public.users'::regclass
order by c.conname;

select indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename = 'users'
order by indexname;

-- Expect a unique constraint or unique index on public.users.auth_user_id
-- before creating the foreign key below. partners.user_id and
-- subscriptions.user_id already reference that column.

-- 2) Create the send log only after the inspect looks right.
-- Test sends use campaign january15-2027-test.
-- The January 1 send uses january15-2027.

create table if not exists public.marketing_email_sends (
  id bigint generated always as identity primary key,
  campaign text not null,
  user_id uuid not null references public.users (auth_user_id) on delete cascade,
  email text not null,
  status text not null check (status in ('pending', 'sent', 'failed')),
  resend_id text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campaign, user_id)
);

create index if not exists marketing_email_sends_campaign_idx
  on public.marketing_email_sends (campaign);

alter table public.marketing_email_sends enable row level security;
revoke all on public.marketing_email_sends from anon, authenticated;

-- 3) Confirm
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'marketing_email_sends'
order by ordinal_position;

select
  tc.constraint_name,
  kcu.column_name,
  ccu.table_name as foreign_table,
  ccu.column_name as foreign_column,
  rc.delete_rule
from information_schema.table_constraints tc
join information_schema.key_column_usage kcu
  on tc.constraint_name = kcu.constraint_name
 and tc.table_schema = kcu.table_schema
join information_schema.constraint_column_usage ccu
  on ccu.constraint_name = tc.constraint_name
 and ccu.table_schema = tc.table_schema
join information_schema.referential_constraints rc
  on rc.constraint_name = tc.constraint_name
 and rc.constraint_schema = tc.table_schema
where tc.table_schema = 'public'
  and tc.table_name = 'marketing_email_sends'
  and tc.constraint_type = 'FOREIGN KEY';

select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename = 'marketing_email_sends';
