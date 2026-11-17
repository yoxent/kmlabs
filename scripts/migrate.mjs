// Applies migrations/*.sql in sorted order against the app's database.
// Skips cleanly when no Postgres URL is set, so builds without a database pass
// and local runs use PGlite instead. On Vercel the Supabase integration provides
// POSTGRES_URL and POSTGRES_URL_NON_POOLING.
import { readdir, readFile } from "node:fs/promises";
import pg from "pg";
import { looksLikePooler, resolveDatabaseUrl, resolveDirectDatabaseUrl } from "../lib/database-url.mjs";

const pooled = resolveDatabaseUrl();
const url = resolveDirectDatabaseUrl();
const files = (await readdir("migrations").catch(() => []))
  .filter((f) => f.endsWith(".sql"))
  .sort();
if (url === "" || files.length === 0) {
  console.log("migrate: nothing to do");
  process.exit(0);
}
if (looksLikePooler(url)) {
  console.error(
    "migrate: refusing to migrate through a transaction pooler. Set POSTGRES_URL_NON_POOLING to the direct or session-mode URL (port 5432).",
  );
  process.exit(1);
}
if (pooled !== "" && pooled !== url) {
  console.log("migrate: using the direct connection");
}
// The session lock needs a direct or session-mode connection. POSTGRES_URL goes
// through the transaction pooler, which would drop the lock after this script exits.
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query("set lock_timeout = '60s'");
  await client.query("select pg_advisory_lock(7272741)");
  await client.query(
    "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
  );
  const done = new Set((await client.query("select name from schema_migrations")).rows.map((r) => r.name));
  for (const file of files.filter((f) => !done.has(f))) {
    await client.query("begin");
    try {
      await client.query(await readFile(`migrations/${file}`, "utf8"));
      await client.query("insert into schema_migrations (name) values ($1)", [file]);
      await client.query("commit");
      console.log(`migrate: applied ${file}`);
    } catch (error) {
      await client.query("rollback");
      throw error;
    }
  }
} finally {
  await client.end();
}
