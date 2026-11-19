-- Durable counters for wrong access-code guesses. One in-memory Map per
-- serverless instance would allow N instances x the limit, and a cold start
-- would forget every failure, so the count lives in a row that survives both.
-- Expired rows are ignored by the query and swept opportunistically.
create table if not exists auth_attempts (
  key text primary key,
  failures integer not null default 0,
  reset_at timestamptz not null
);

-- The sweep deletes by time; an index keeps it from scanning the table.
create index if not exists auth_attempts_reset_at_idx on auth_attempts (reset_at);

-- Nothing reaches this table through Supabase's public roles. The app connects as
-- the database owner, which bypasses row level security, the same as the other
-- tables here; enabling it with no policies keeps the anon key out. The role
-- checks keep this file runnable on a plain Postgres (PGlite locally), where
-- those Supabase roles do not exist.
alter table public.auth_attempts enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on table public.auth_attempts from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table public.auth_attempts from authenticated;
  end if;
end $$;
