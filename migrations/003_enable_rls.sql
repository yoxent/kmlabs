-- The app reaches these tables as the database owner, which bypasses row level
-- security. The public API roles must not. Enabling RLS with no policies, and
-- revoking the default grants, closes that path. The publishable key is in the
-- browser, so an open public table would skip the shop access code.
--
-- schema_migrations is created by scripts/migrate.mjs, not by a migration, so it
-- does not exist on the PGlite path (lib/db.ts runs these files directly). Each
-- statement is guarded so this file is valid on both engines and a missing table
-- never stops the later migrations from applying.
do $$
declare
  t text;
  r text;
begin
  foreach t in array array['app_state', 'quote_counter', 'schema_migrations'] loop
    if exists (
      select 1 from pg_tables where schemaname = 'public' and tablename = t
    ) then
      execute format('alter table public.%I enable row level security', t);
    end if;
  end loop;

  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      foreach t in array array['app_state', 'quote_counter', 'schema_migrations'] loop
        if exists (
          select 1 from pg_tables where schemaname = 'public' and tablename = t
        ) then
          execute format('revoke all on table public.%I from %I', t, r);
        end if;
      end loop;
    end if;
  end loop;
end $$;
