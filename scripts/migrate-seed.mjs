/* Apply the SQL migrations to a seed file, so `pg:dev` can show their effect
   without touching the live database.

   Why: `npm run db:copy` snapshots production, and production only carries the
   data migrations that have actually been run there. Testing a migration locally
   therefore needs the migration applied to the *seed*, not just to the running
   PGlite — the dev server runs migrations at startup and then immediately
   overwrites the payload with the seed, so a migration's work is invisible until
   the seed itself contains it.

   Reads the seed, runs every migrations/*.sql against a throwaway PGlite holding
   it, and writes the result back. A `.before` copy is left beside it so the
   change can be inspected or undone.

     node scripts/migrate-seed.mjs                       (test-data/shop-copy.json)
     node scripts/migrate-seed.mjs --file test-data/other.json
     node scripts/migrate-seed.mjs --dry-run             (report, write nothing) */

import { readdir, readFile, writeFile, copyFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

function arg(name, fallback = "") {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const dryRun = process.argv.includes("--dry-run");
const file = arg("--file", "test-data/shop-copy.json");

const raw = await readFile(file, "utf8").catch(() => "");
if (!raw.trim()) {
  console.error(`no seed at ${file} — run \`npm run db:copy\` first`);
  process.exit(1);
}

let parsed;
try {
  parsed = JSON.parse(raw);
} catch (e) {
  console.error(`${file} is not valid JSON: ${e.message}`);
  process.exit(1);
}
const payload = parsed.payload;
if (!payload || typeof payload !== "object") {
  console.error(`${file} has no payload`);
  process.exit(1);
}

const before = JSON.parse(JSON.stringify(payload));

const db = new PGlite();
await db.exec(
  "create table app_state (id text primary key, payload jsonb not null,"
  + " revision bigint not null default 1, updated_at timestamptz not null default now())",
);
await db.query("insert into app_state (id, payload, revision) values ($1, $2, $3)", [
  "shared",
  payload,
  Number(parsed.revision) || 0,
]);

const files = (await readdir("migrations")).filter((f) => f.endsWith(".sql")).sort();
for (const name of files) {
  await db.exec(await readFile(`migrations/${name}`, "utf8"));
}

const row = (await db.query("select payload, revision from app_state where id = 'shared'")).rows[0];
const after = row.payload;

/* Report what moved, per quote, so this is reviewable rather than a leap. */
const beforeById = new Map((before.quotes || []).map((q) => [q.id, q]));
const changed = [];
for (const q of after.quotes || []) {
  const prior = beforeById.get(q.id);
  if (!prior) continue;
  if (JSON.stringify(prior) === JSON.stringify(q)) continue;
  const label = q.number || q.id;
  if (Array.isArray(q.payments) && !Object.prototype.hasOwnProperty.call(prior, "payments")) {
    const rows = q.payments.map((p) => `${p.amount} on ${p.date}`);
    changed.push(`${label}  + payments: ${rows.join(" | ")}  (was none)`);
  } else {
    changed.push(`${label}  changed: ${JSON.stringify(prior).slice(0, 60)}… -> ${JSON.stringify(q).slice(0, 60)}…`);
  }
}

console.log(`seed      : ${file}`);
console.log(`migrations: ${files.length} (${files.join(", ")})`);
console.log(`quotes    : ${(before.quotes || []).length} -> ${(after.quotes || []).length}`);
console.log("");
if (!changed.length) {
  console.log("no quote changed. Nothing to write.");
  process.exit(0);
}
for (const line of changed) console.log("  " + line);
console.log("");

if (dryRun) {
  console.log("dry run. nothing written.");
  process.exit(0);
}

await copyFile(file, file + ".before");
const next = { payload: after, revision: Number(row.revision) || Number(parsed.revision) || 0 };
await writeFile(file, JSON.stringify(next, null, 2) + "\n", "utf8");
console.log(`wrote ${file} (previous kept as ${file}.before)`);
console.log("run `npm run pg:fresh` to load it");
