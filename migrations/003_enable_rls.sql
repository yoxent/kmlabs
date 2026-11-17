-- The app reaches these tables as the database owner, which bypasses row level
-- security. The public API roles must not. Enabling RLS with no policies, and
-- revoking the default grants, closes that path. The publishable key is in the
-- browser, so an open public table would skip the shop access code.
alter table public.app_state enable row level security;
alter table public.quote_counter enable row level security;
alter table public.schema_migrations enable row level security;

revoke all on table public.app_state from anon, authenticated;
revoke all on table public.quote_counter from anon, authenticated;
revoke all on table public.schema_migrations from anon, authenticated;
