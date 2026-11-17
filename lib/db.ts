import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
let pool: pg.Pool | undefined;
let local: Promise<PGlite> | undefined;

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    pool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await pool.query(text, params)).rows as T[];
  }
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
    pool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    const client = await pool.connect();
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

async function startLocal(): Promise<PGlite> {
  // PGlite keeps the dataset in memory for this process, which is what makes the
  // app runnable on this VM and in local development with no setup.
  const db = new PGlite();
  const files = (await readdir("migrations").catch(() => []))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}
