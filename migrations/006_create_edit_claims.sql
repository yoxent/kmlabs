-- Who has which record open right now. Written by a heartbeat the page sends
-- while a quote is loaded, and read to warn the next person before they open the
-- same one.
--
-- Deliberately advisory, not a lock. A lock needs a guaranteed release, and the
-- failure mode of a missed release is a record nobody can ever open again. A row
-- that simply goes stale after a minute has no such failure: the warning clears
-- itself whether or not anyone cleaned up.
create table if not exists edit_claims (
  record_id text not null,
  device_id text not null,
  label text not null default '',
  seen_at timestamptz not null default now(),
  primary key (record_id, device_id)
);

-- The lookup is "who else is on this record, recently".
create index if not exists edit_claims_record_seen_idx on edit_claims (record_id, seen_at);

-- Nothing reaches this table through Supabase's public roles.
alter table public.edit_claims enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on table public.edit_claims from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table public.edit_claims from authenticated;
  end if;
end $$;
