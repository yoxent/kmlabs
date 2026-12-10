/* Prove the payment-ledger migration is correct before it reaches a real database.

   Runs the migration's SQL against a throwaway PGlite database seeded with the
   shop's actual payload, then checks the result two ways:
     1. every patched quote's rows match what the model computes, and
     2. the patched quote still derives the pay status it already carried.

   A migration that touches recorded money is not worth trusting on inspection.
   Exits non-zero if any quote disagrees, so it can gate a commit.

     node scripts/check-payment-backfill.mjs [--url http://localhost:3999] [--code test] */

import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import {
  quoteGrandTotal,
  quoteDownPaymentDue,
  derivePayStatusFromPayments,
} from "../lib/shop-model.mjs";

function arg(name, fallback = "") {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const base = arg("--url", "http://localhost:3999").replace(/\/+$/, "");
const code = arg("--code", "test");

const res = await fetch(`${base}/api/state`, { headers: { "x-kmlabs-code": code } });
if (!res.ok) {
  console.error(`could not read ${base}/api/state: ${res.status}`);
  process.exit(1);
}
const { state } = await res.json();

const db = new PGlite();
await db.exec(
  "create table app_state (id text primary key, payload jsonb not null,"
  + " revision bigint not null default 1, updated_at timestamptz not null default now())",
);
await db.query("insert into app_state (id, payload, revision) values ($1, $2, $3)", ["shared", state, 1]);

await db.exec(readFileSync("migrations/007_backfill_payment_ledger.sql", "utf8"));

/* Running it twice must change nothing: the filter stops matching once the key
   exists. This is the idempotence the migration runner relies on. */
const afterOnce = (await db.query("select payload, revision from app_state where id = 'shared'")).rows[0];
await db.exec(readFileSync("migrations/007_backfill_payment_ledger.sql", "utf8"));
const afterTwice = (await db.query("select payload, revision from app_state where id = 'shared'")).rows[0];

/* Only quotes that did NOT have a ledger before are this migration's work.
   Pre-existing ledgers are a different shape (one row, or a different split) and
   comparing them here would report the migration as broken when it never touched
   them. */
const hadLedger = new Set(
  (state.quotes || [])
    .filter((q) => q && Object.prototype.hasOwnProperty.call(q, "payments"))
    .map((q) => q.id),
);
const patched = (afterOnce.payload.quotes || []).filter(
  (q) => Array.isArray(q.payments) && !hadLedger.has(q.id),
);
const untouched = (afterOnce.payload.quotes || []).filter((q) => hadLedger.has(q.id));

console.log(`quotes in payload : ${(state.quotes || []).length}`);
console.log(`quotes patched    : ${patched.length}`);
console.log(`already had rows  : ${untouched.length} (left alone, not compared)`);
console.log("");

/* A pre-existing ledger must come through byte-identical. */
let clobbered = 0;
for (const q of untouched) {
  const before = state.quotes.find((x) => x.id === q.id);
  if (JSON.stringify(before.payments) !== JSON.stringify(q.payments)) {
    clobbered += 1;
    console.log(`${String(q.number || q.id).padEnd(10)} FAIL existing ledger changed`);
  }
}
if (clobbered) console.log("");

let bad = 0;
for (const q of patched) {
  const before = state.quotes.find((x) => x.id === q.id);
  const rows = q.payments || [];
  const sum = rows.reduce((a, r) => a + Number(r.amount || 0), 0);
  /* No fee stamp: this compares the ladder with the raw formula that built it. */
  const wantDp = quoteDownPaymentDue(before);
  const wantTotal = quoteGrandTotal(before);
  const derived = derivePayStatusFromPayments(q);

  const okDp = Math.abs(Number(rows[0]?.amount) - wantDp) <= 0.005;
  const okSum = Math.abs(sum - wantTotal) <= 0.005;
  const okStatus = derived === before.payStatus;
  const okRows = rows.length === 2;
  const okDay = rows.every((r) => r.date === before.statusDates?.payment?.["Fully Paid"]);
  const pass = okDp && okSum && okStatus && okRows && okDay;
  if (!pass) bad += 1;

  console.log(
    `${String(q.number || q.id).padEnd(10)} ${pass ? "ok  " : "FAIL"} `
    + `${Number(rows[0]?.amount).toFixed(2)} + ${Number(rows[1]?.amount).toFixed(2)} = ${sum.toFixed(2)} `
    + `(want ${wantDp.toFixed(2)} + ${(wantTotal - wantDp).toFixed(2)} = ${wantTotal.toFixed(2)}) `
    + `derives ${derived}${okStatus ? "" : " != " + before.payStatus}`,
  );
}

const changedAgain = afterTwice.revision !== afterOnce.revision;
console.log("");
console.log(`idempotent: ${changedAgain ? "NO — second run advanced revision" : "yes"}`);
console.log(`mismatches: ${bad}`);

if (bad || changedAgain || clobbered) process.exit(1);
console.log("ok: migration matches the model on every patched quote");
