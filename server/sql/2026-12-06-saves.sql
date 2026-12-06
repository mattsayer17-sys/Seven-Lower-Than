-- Save your progress (6 Dec 2026), applied with edge function v20. Only the edge function reads or writes these tables.
-- Both go when the account is deleted (delete_me removes the auth user).
create table if not exists public.shed_saves (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.shed_saves enable row level security; -- no policies: browsers can't read or write saves
revoke all on public.shed_saves from anon, authenticated;

-- Marketing consent record (PECR / UK GDPR): what the player chose, when, and the words they were shown.
create table if not exists public.shed_consents (
  user_id uuid primary key references auth.users(id) on delete cascade,
  marketing boolean not null default false,
  wording text not null default '',
  changed_at timestamptz not null default now()
);
alter table public.shed_consents enable row level security;
revoke all on public.shed_consents from anon, authenticated;
