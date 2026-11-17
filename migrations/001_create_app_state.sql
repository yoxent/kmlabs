-- One shared dataset for the whole business. There is a single row holding the
-- app state as JSONB: the client already models state as one object, and a small
-- business-scale dataset does not benefit from splitting it across tables.
-- Access is controlled by a shared access code checked by the server, not by
-- per-user rows, so no user or session tables are needed.
create table if not exists app_state (
  id text primary key,
  payload jsonb not null,
  revision bigint not null default 1,
  updated_at timestamptz not null default now()
);
