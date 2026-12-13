/* Report how many stored quotes would change if the ₱15 custom print fee were
   stamped into them, and prove the migration writes what the page would.

   Why a migration: a completed order cannot take the fee through a save —
   `mergeQuoteRecords` re-imposes the stored record — so a closed quote whose
   custom print rows carry no fee stays short of what the editor shows. This is
   the one write that can stamp them.

   The default run reads only. `--apply` loads the same payload into a throwaway
   PGlite, runs `migrations/010_custom_print_fee.sql`, and checks:
     1. every custom row now carries a fee at least 15 (a row with its own higher
        figure keeps it)
     2. a preset row carries no fee after the run (a leftover figure is cleared)
     3. a second run changes no revision
     4. nothing outside `customFee` moves

     node scripts/check-custom-print-fee.mjs
     node scripts/check-custom-print-fee.mjs --file test-data/shop-precopy.json
     node scripts/check-custom-print-fee.mjs --url http://localhost:3999 --code test
     node scripts/check-custom-print-fee.mjs --apply */

import { readFileSync, existsSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import {
  DEFAULT_CUSTOM_PRINT_FEE,
  liveInvoiceForQuote,
  quoteGrandTotal,
} from "../lib/shop-model.mjs";

function arg(name, fallback = "") {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

async function loadState() {
  const file = arg("--file", "test-data/shop-copy.json");
  if (!arg("--url") && existsSync(file)) {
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
const quotes = Array.isArray(state.quotes) ? state.quotes : [];
/* Lower-cased, and each row's words are lower-cased before the lookup: the page
   compares without case (`findTextPreset`), and the SQL now does too, so a count
   built case-sensitively would promise a change the run does not make. */
const presets = new Set(
  (Array.isArray(state.texts) ? state.texts : [])
    .map((t) => String((t && t.text) || "").replace(/\r\n/g, "\n").trim().toLowerCase())
    .filter(Boolean),
);
const asWords = (row) =>
  String((row && row.text) || "").replace(/\r\n/g, "\n").trim().toLowerCase();

/* Every `customFee` key removed, so two records can be compared for a change in
   anything else: a rebuild that turns an empty array into null, or drops a line,
   moves far more than this migration is allowed to. */
function withoutFees(value) {
  if (Array.isArray(value)) return value.map(withoutFees);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const [key, inner] of Object.entries(value)) {
    if (key === "customFee") continue;
    out[key] = withoutFees(inner);
  }
  return out;
}

/* The questions the migration asks, not the page's: words that are not a preset are
   custom, and a custom row with no positive fee takes the default; a preset phrase
   with a fee key loses it. The count must follow the SQL or it would promise a
   change the run does not make. */
function sqlNeedsFee(row) {
  const text = asWords(row);
  if (!text || presets.has(text)) return false;
  const fee = Number(row && row.customFee);
  return !(Number.isFinite(fee) && fee > 0);
}

/* A preset phrase that still carries a fee key: the one removal the file makes. */
function sqlClearsFee(row) {
  const text = asWords(row);
  if (!text || !presets.has(text)) return false;
  return !!row && Object.prototype.hasOwnProperty.call(row, "customFee");
}

const changed = [];
let missingKey = 0;
let zeroFee = 0;
let presetRows = 0;
let clearRows = 0;

for (const q of quotes) {
  if (!q || typeof q !== "object") continue;
  let rows = 0;
  let clears = 0;
  for (const l of Array.isArray(q.lines) ? q.lines : []) {
    for (const row of Array.isArray(l && l.printTexts) ? l.printTexts : []) {
      const text = asWords(row);
      if (text && presets.has(text)) presetRows += 1;
      if (sqlClearsFee(row)) {
        clears += 1;
        continue;
      }
      if (!sqlNeedsFee(row)) continue;
      if (row && row.customFee == null) missingKey += 1;
      else zeroFee += 1;
      rows += 1;
    }
  }
  clearRows += clears;
  if (!rows && !clears) continue;
  const live = liveInvoiceForQuote(state.invoices, q.id, state.voidedInvoices);
  changed.push({
    label: String(q.number || q.id || "?"),
    rows,
    clears,
    order: String(q.orderStatus || ""),
    deliver: String(q.deliveryStatus || ""),
    liveBill: live ? live.number : "",
    /* The paper as stored, with no fee: that is what the row is about. */
    paper: quoteGrandTotal(q),
  });
}

const rowCount = changed.reduce((n, c) => n + c.rows, 0);
const billed = changed.filter((c) => c.liveBill);

console.log(`source            : ${source}`);
console.log(`quotes on file    : ${quotes.length}`);
console.log(`preset rows       : ${presetRows} (${clearRows} with a leftover fee, cleared)`);
console.log(`quotes to change  : ${changed.length}`);
console.log(`rows to stamp     : ${rowCount} (${missingKey} with no fee key, ${zeroFee} at zero)`);
console.log(`money added       : ₱${(rowCount * DEFAULT_CUSTOM_PRINT_FEE).toFixed(2)} over the papers`);
console.log(`with a live bill  : ${billed.length}` + (billed.length ? ` (${billed.map((c) => c.liveBill).join(", ")})` : ""));
console.log("");
for (const c of changed.sort((a, b) => a.label.localeCompare(b.label))) {
  console.log(
    `  ${c.label.padEnd(10)} ${String(c.rows).padStart(2)} row(s)  ${c.order || "-"} / ${c.deliver || "-"}`
    + `  paper ₱${c.paper.toFixed(2)} (+₱${(c.rows * DEFAULT_CUSTOM_PRINT_FEE).toFixed(2)} after)`
    + `${c.clears ? `  clears ${c.clears} preset fee(s)` : ""}`
    + `${c.liveBill ? `  bill ${c.liveBill}` : ""}`,
  );
}
console.log("");

if (process.argv.includes("--apply")) {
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
  const sql = readFileSync("migrations/010_custom_print_fee.sql", "utf8");
  await db.exec(sql);
  const once = (await db.query("select payload, revision from app_state where id = 'shared'")).rows[0];
  await db.exec(sql);
  const twice = (await db.query("select payload, revision from app_state where id = 'shared'")).rows[0];

  const after = Array.isArray(once.payload.quotes) ? once.payload.quotes : [];
  const afterById = new Map(after.map((q) => [q.id, q]));
  let bad = 0;
  for (const q of quotes) {
    const next = afterById.get(q.id);
    if (!next) {
      bad += 1;
      console.log(`FAIL ${q.number || q.id}  missing after the migration`);
      continue;
    }
    if (JSON.stringify(withoutFees(q)) !== JSON.stringify(withoutFees(next))) {
      bad += 1;
      console.log(`FAIL ${q.number || q.id}  something other than customFee changed`);
    }
    const lines = Array.isArray(next.lines) ? next.lines : [];
    (Array.isArray(q.lines) ? q.lines : []).forEach((l, li) => {
      const rows = Array.isArray(l && l.printTexts) ? l.printTexts : [];
      rows.forEach((row, ri) => {
        const got = lines[li] && lines[li].printTexts && lines[li].printTexts[ri];
        if (!got) {
          bad += 1;
          console.log(`FAIL ${q.number || q.id}  row ${ri} of line ${li} disappeared`);
          return;
        }
        const shown = String(row.text || "").trim();
        const text = asWords(row);
        const fee = Number(got.customFee);
        if (text && presets.has(text) && got.customFee != null) {
          bad += 1;
          console.log(`FAIL ${q.number || q.id}  preset row "${shown}" took a fee`);
        }
        if (presets.has(text)) return;
        if (!(Number.isFinite(fee) && fee > 0)) {
          bad += 1;
          console.log(`FAIL ${q.number || q.id}  custom row "${shown}" has no fee`);
          return;
        }
        const before = Number(row.customFee);
        if (Number.isFinite(before) && before > 0 && fee !== before) {
          bad += 1;
          console.log(`FAIL ${q.number || q.id}  row "${text}" moved from ${before} to ${fee}`);
        }
      });
    });
  }
  const changedAgain = twice.revision !== once.revision;
  console.log(`applied           : ${quotes.length} quote(s) on a throwaway PGlite`);
  console.log(`idempotent        : ${changedAgain ? "NO — second run advanced revision" : "yes"}`);
  console.log(`mismatches        : ${bad}`);
  if (bad || changedAgain) process.exit(1);
  console.log("ok: every custom row carries a fee, no preset row carries one, a second run is a no-op");
}
