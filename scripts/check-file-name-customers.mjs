/* Prove the file-name-customers migration matches the book's grouping before it
   reaches a real database.

   Seeds a throwaway PGlite with a shop payload, runs
   `migrations/009_file_name_customers.sql`, then checks:
     1. every non-test name-group from `normalizeBuyerName` lands on one id
     2. different name-groups do not share an id
     3. the directory (`customerGroups`) has no by-name rows left among those
        quotes
     4. `customerNames` pins each new id
     5. a second run is a no-op (revision unchanged)
     6. test quotes and quotes that already had an id are left alone

   Prefer the seed file from `npm run db:copy`. Falls back to a running pg:dev
   state when `--url` is given.

     node scripts/check-file-name-customers.mjs
     node scripts/check-file-name-customers.mjs --file test-data/shop-copy.json
     node scripts/check-file-name-customers.mjs --url http://localhost:3999 --code test */

import { readFileSync, existsSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import {
  customerGroups,
  normalizeBuyerName,
  quotesForCustomerBook,
} from "../lib/shop-model.mjs";

function arg(name, fallback = "") {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

async function loadState() {
  const file = arg("--file", "test-data/shop-copy.json");
  if (existsSync(file)) {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    const state = parsed.payload || parsed.state;
    if (!state || typeof state !== "object") {
      console.error(`${file} has no payload`);
      process.exit(1);
    }
    return { state, source: file, revision: Number(parsed.revision) || 0 };
  }
  const base = arg("--url", "").replace(/\/+$/, "");
  if (!base) {
    console.error(`no seed at ${file} — run \`npm run db:copy\` first (or pass --url)`);
    process.exit(1);
  }
  const code = arg("--code", "test");
  const res = await fetch(`${base}/api/state`, { headers: { "x-kmlabs-code": code } });
  if (!res.ok) {
    console.error(`could not read ${base}/api/state: ${res.status}`);
    process.exit(1);
  }
  const body = await res.json();
  return { state: body.state, source: base, revision: Number(body.revision) || 0 };
}

const { state, source } = await loadState();
const beforeQuotes = Array.isArray(state.quotes) ? state.quotes : [];

const db = new PGlite();
await db.exec(
  "create table app_state (id text primary key, payload jsonb not null,"
  + " revision bigint not null default 1, updated_at timestamptz not null default now())",
);
await db.query("insert into app_state (id, payload, revision) values ($1, $2, $3)", [
  "shared",
  state,
  1,
]);

const sql = readFileSync("migrations/009_file_name_customers.sql", "utf8");
await db.exec(sql);
const afterOnce = (await db.query("select payload, revision from app_state where id = 'shared'")).rows[0];
await db.exec(sql);
const afterTwice = (await db.query("select payload, revision from app_state where id = 'shared'")).rows[0];

const afterQuotes = afterOnce.payload.quotes || [];
const beforeById = new Map(beforeQuotes.map((q) => [q.id, q]));
const afterById = new Map(afterQuotes.map((q) => [q.id, q]));

/* Name groups the book would have made from quotes that still needed an id. */
const needGroups = new Map();
for (const q of quotesForCustomerBook(beforeQuotes)) {
  if (String(q.customerId || "").trim()) continue;
  const norm = normalizeBuyerName(q.buyer);
  if (!norm) continue;
  const list = needGroups.get(norm) || [];
  list.push(q);
  needGroups.set(norm, list);
}

let bad = 0;
const usedIds = new Map();
const assigned = [];

for (const [norm, members] of needGroups) {
  const ids = new Set(
    members.map((q) => String(afterById.get(q.id)?.customerId || "").trim()).filter(Boolean),
  );
  if (ids.size !== 1) {
    bad += 1;
    console.log(`FAIL name:${norm}  expected one id, got ${[...ids].join(",") || "(none)"} across ${members.length} quote(s)`);
    continue;
  }
  const id = [...ids][0];
  if (!/^c-[0-9a-f]{8}$/.test(id)) {
    bad += 1;
    console.log(`FAIL name:${norm}  id shape ${id}`);
    continue;
  }
  if (usedIds.has(id) && usedIds.get(id) !== norm) {
    bad += 1;
    console.log(`FAIL id ${id} shared by name:${usedIds.get(id)} and name:${norm}`);
    continue;
  }
  usedIds.set(id, norm);
  const pin = afterOnce.payload.customerNames?.[id];
  const newest = members
    .slice()
    .sort((a, b) => String(b.savedAt || "").localeCompare(String(a.savedAt || "")))[0];
  const wantName = String(newest?.buyer || "").trim();
  if (!pin) {
    bad += 1;
    console.log(`FAIL ${id}  customerNames pin missing (want ${wantName})`);
    continue;
  }
  assigned.push({
    id,
    name: pin,
    norm,
    quotes: members.map((q) => q.number || q.id).join(","),
  });
}

/* Quotes that already had an id, and test quotes, must be byte-identical. */
let clobbered = 0;
for (const q of beforeQuotes) {
  const after = afterById.get(q.id);
  if (!after) {
    bad += 1;
    console.log(`FAIL ${q.number || q.id}  missing after migration`);
    continue;
  }
  const hadId = String(q.customerId || "").trim();
  if (q.isTest === true || hadId) {
    if (JSON.stringify(q) !== JSON.stringify(after)) {
      clobbered += 1;
      console.log(`FAIL ${q.number || q.id}  protected quote changed`);
    }
  }
}

const groups = customerGroups(
  afterQuotes,
  afterOnce.payload.customerNames,
  afterOnce.payload.customerAliases,
);
const byName = groups.filter((g) => !g.customerId);
const filed = groups.filter((g) => g.customerId);

console.log(`source           : ${source}`);
console.log(`quotes           : ${beforeQuotes.length}`);
console.log(`name groups filed: ${assigned.length}`);
console.log(`directory after  : ${groups.length} (${filed.length} filed, ${byName.length} by name)`);
console.log("");
for (const row of assigned.sort((a, b) => a.name.localeCompare(b.name))) {
  console.log(`  ${row.name.padEnd(28)} ${row.id}  ← ${row.quotes}`);
}
console.log("");

const changedAgain = afterTwice.revision !== afterOnce.revision;
console.log(`idempotent: ${changedAgain ? "NO — second run advanced revision" : "yes"}`);
console.log(`by-name left: ${byName.length}${byName.length ? " (" + byName.map((g) => g.displayName).join(", ") + ")" : ""}`);
console.log(`mismatches: ${bad}`);
console.log(`clobbered : ${clobbered}`);

if (bad || changedAgain || clobbered || byName.length) process.exit(1);
console.log("ok: every name-only buyer is filed; directory has no by-name rows");
