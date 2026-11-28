/* A throwaway copy of the shop record for testing, never the live database.

   Usage: node scripts/make-test-db.mjs [outfile]
   Reads the live record once (read-only) and writes it to a JSON file that the
   local dev server can load instead of POSTGRES_URL. Nothing is written back. */
import { writeFile } from "node:fs/promises";

const out = process.argv[2] || "test-data/shop-copy.json";

const url = (process.env.POSTGRES_URL || process.env.DATABASE_URL || "").trim();
if (!url) {
  console.error("No POSTGRES_URL. Set one to copy from, or point the app at PGlite.");
  process.exit(1);
}

const { default: pg } = await import("pg");
const client = new pg.Client({ connectionString: url });
await client.connect();
const { rows } = await client.query("select payload, revision from app_state where id = 'shared'");
await client.end();

if (!rows.length) {
  console.error("No app_state row found.");
  process.exit(1);
}

await writeFile(out, JSON.stringify({ payload: rows[0].payload, revision: Number(rows[0].revision) }, null, 2));
const quotes = rows[0].payload.quotes || [];
const snaps = quotes.reduce((a, q) => a + (q.lines || []).filter((l) => l && l.costSnapshot).length, 0);
console.log("copied " + quotes.length + " orders (" + snaps + " recorded costs) to " + out);
console.log("revision " + rows[0].revision + " — the live database was only read.");
