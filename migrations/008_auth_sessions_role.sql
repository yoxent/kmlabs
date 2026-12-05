-- Role stamped when the access code is traded for a session. kmlabs is the
-- restricted view; eddyb is the superset. Default kmlabs fail-closes EddyB-only
-- Calculator surfaces for rows created before this column existed.
alter table public.auth_sessions
  add column if not exists role text not null default 'kmlabs';

alter table public.auth_sessions
  drop constraint if exists auth_sessions_role_check;

alter table public.auth_sessions
  add constraint auth_sessions_role_check
  check (role in ('kmlabs', 'eddyb'));