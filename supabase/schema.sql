-- Schema for ai-whatsapp-lead-agent (Supabase / Postgres)
-- Run in the Supabase SQL editor or with psql. Safe to re-run.


-- One row per WhatsApp contact (lead)
create table if not exists public.leads (
  id            uuid primary key default gen_random_uuid(),
  wa_id         text not null unique,            -- WhatsApp phone id of the contact
  name          text,
  status        text not null default 'cold'
                check (status in ('hot', 'warm', 'cold', 'spam')),
  score         smallint not null default 0 check (score between 0 and 100),
  intent        text,
  summary       text,
  last_message  text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists leads_status_idx on public.leads (status, score desc);

-- Idempotency: Meta may deliver the same webhook more than once
create table if not exists public.processed_messages (
  message_id   text primary key,
  wa_id        text not null,
  received_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- The webhook writes with the SERVICE ROLE key from the server, which bypasses
-- RLS. Browser clients use the anon/authenticated roles, so they get no access
-- unless a policy explicitly grants it.
-- ---------------------------------------------------------------------------
alter table public.leads enable row level security;
alter table public.leads force row level security;
alter table public.processed_messages enable row level security;
alter table public.processed_messages force row level security;

-- Remove default table privileges from public API roles (defense in depth)
revoke all on public.leads from anon, authenticated;
revoke all on public.processed_messages from anon, authenticated;

-- Staff dashboard: signed-in users may READ leads only if they are listed in staff_users.
create table if not exists public.staff_users (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.staff_users enable row level security;
revoke all on public.staff_users from anon, authenticated;

-- Helper runs as definer so the policy does not need to expose staff_users itself.
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.staff_users s where s.user_id = (select auth.uid()));
$$;

revoke all on function public.is_staff() from public;
grant execute on function public.is_staff() to authenticated;

grant select on public.leads to authenticated;

drop policy if exists "staff can read leads" on public.leads;
create policy "staff can read leads"
  on public.leads
  for select
  to authenticated
  using (public.is_staff());

-- No insert/update/delete policies for anon or authenticated:
-- writes only happen from the server with the service role key.
-- processed_messages has no policies at all: only the service role can touch it.
