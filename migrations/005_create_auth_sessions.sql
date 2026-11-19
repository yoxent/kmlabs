-- Access sessions. The shared code stays the one secret a person types; what it
-- buys is a row here. The browser then holds an opaque token in an HttpOnly
-- cookie, so a script on the page cannot read it and a stolen laptop's session
-- can be ended by deleting one row.
--
-- Only a hash of the token is stored, never the token itself: a copy of this
-- table would otherwise be a set of working sessions.
create table if not exists auth_sessions (
  token_hash text primary key,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_seen_at timestamptz not null default now()
);

-- Expired rows are ignored by the lookup and swept as they are noticed, so the
-- index that makes both cheap is on the expiry.
create index if not exists auth_sessions_expires_at_idx on auth_sessions (expires_at);

-- Nothing reaches this table through Supabase's public roles. The app connects as
-- the database owner, which bypasses row level security; enabling it with no
-- policies keeps the publishable key out, the same as the other tables here.
alter table public.auth_sessions enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on table public.auth_sessions from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table public.auth_sessions from authenticated;
  end if;
end $$;
