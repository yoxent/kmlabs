import { readdir, readFile } from "node:fs/promises";
import pg from "pg";
import { pgConfig, resolveDatabaseUrl } from "./database-url.mjs";

const databaseUrl = resolveDatabaseUrl();
const onVercel = process.env.VERCEL === "1";
let pool: pg.Pool | undefined;
let local: Promise<LocalDb> | undefined;

type LocalDb = {
  query<T>(text: string, params?: unknown[]): Promise<{ rows: T[] }>;
  exec(text: string): Promise<unknown>;
};

function getPool(): pg.Pool {
  // One connection per instance. Supabase's transaction pooler is already in front,
  // and a larger pool on each serverless instance exhausts it.
  pool ??= new pg.Pool({
    ...pgConfig(databaseUrl),
    max: onVercel ? 1 : 5,
    idleTimeoutMillis: onVercel ? 5_000 : 30_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: onVercel,
  });
  return pool;
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    return (await getPool().query(text, params)).rows as T[];
  }
  assertLocalAllowed();
  local ??= startLocal().catch((error: unknown) => {
    local = undefined;
    throw error;
  });
  return (await (await local).query<T>(text, params)).rows;
}

/* Runs several statements on ONE connection inside a transaction, so a
   read-modify-write cannot interleave with another request. This is what makes
   quote-number allocation safe: the row lock and the write commit together.
   Postgres serialises the whole block; PGlite serialises because it is a single
   connection with a single statement queue. */
export async function transaction<T>(
  fn: (run: <R = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<R[]>) => Promise<T>,
): Promise<T> {
  if (databaseUrl !== "") {
    const client = await getPool().connect();
    try {
      await client.query("begin");
      const run = async <R = Record<string, unknown>>(text: string, params: unknown[] = []) =>
        (await client.query(text, params)).rows as R[];
      const result = await fn(run);
      await client.query("commit");
      return result;
    } catch (error) {
      try { await client.query("rollback"); } catch { /* connection may be gone */ }
      throw error;
    } finally {
      client.release();
    }
  }

  assertLocalAllowed();
  local ??= startLocal().catch((error: unknown) => {
    local = undefined;
    throw error;
  });
  const db = await local;
  const run = async <R = Record<string, unknown>>(text: string, params: unknown[] = []) =>
    (await db.query<R>(text, params)).rows;
  await db.exec("begin");
  try {
    const result = await fn(run);
    await db.exec("commit");
    return result;
  } catch (error) {
    try { await db.exec("rollback"); } catch { /* ignore */ }
    throw error;
  }
}

function assertLocalAllowed(): void {
  if (!onVercel) return;
  throw new Error(
    "POSTGRES_URL is required on Vercel. In-memory PGlite does not persist across serverless instances.",
  );
}

async function startLocal(): Promise<LocalDb> {
  // PGlite keeps the dataset in memory for this process, which is what makes the
  // app runnable locally with no setup. Loaded only on that path so a Vercel
  // function never starts the WASM database.
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  const files = (await readdir("migrations").catch(() => []))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  /* A copy of the shop, so the app can be exercised against real orders without
     being pointed at the live database. Opt-in by file: nothing loads unless
     `--seed` put one here. Anything unreadable is reported and skipped rather
     than starting with a half-written record. */
  const seeded = await loadSeed(db);
  if (seeded) console.log(`pglite: seeded from ${seeded.file} (${seeded.orders} orders, revision ${seeded.revision})`);
  return db;
}

/* Reads test-data/shop-copy.json, the file scripts/make-test-db.mjs writes and
   scripts/pglite-dev.mjs copies in. Kept here rather than in the dev helper so a
   plain `next dev` in an empty directory also honours it. */
async function loadSeed(db: LocalDb): Promise<{ file: string; orders: number; revision: number } | null> {
  const file = "test-data/shop-copy.json";
  const raw = await readFile(file, "utf8").catch(() => "");
  if (!raw.trim()) return null;
  let parsed: { payload?: unknown; revision?: number };
  try {
    parsed = JSON.parse(raw);
  } catch {
    console.error(`pglite: ${file} is not valid JSON; starting empty`);
    return null;
  }
  const payload = parsed.payload;
  if (!payload || typeof payload !== "object") {
    console.error(`pglite: ${file} has no payload; starting empty`);
    return null;
  }
  const revision = Number(parsed.revision) || 0;
  await db.query(
    "insert into app_state (id, payload, revision) values ('shared', $1, $2) on conflict (id) do update set payload = excluded.payload, revision = excluded.revision",
    [JSON.stringify(payload), revision],
  );
  const orders = Array.isArray((payload as { quotes?: unknown[] }).quotes)
    ? (payload as { quotes: unknown[] }).quotes.length
    : 0;
  return { file, orders, revision };
}
