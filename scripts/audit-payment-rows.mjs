/* Audit existing records against the proposed payment-editor rules.

   The rules being added to the editor:
     R1  Add payment is disabled while the previous row has no amount, so a
         blank row can never sit above a row with value.
     R2  Add payment is disabled once the payments sum reaches the grand total.
     R3  A blank trailing row is dropped on save (`compactQuotePayments`).

   R3 already ships, so a stored payload should never contain a trailing blank.
   R1 and R2 are new, and any record that already violates them is data the
   editor would no longer be able to produce — those are the ones to hand-fix.

   Read-only. Reports per quote; writes nothing.

     node scripts/audit-payment-rows.mjs                         (test-data seed)
     node scripts/audit-payment-rows.mjs --url http://localhost:3999 --code test
     node scripts/audit-payment-rows.mjs --env-file              (live, read only) */

import { readFile } from "node:fs/promises";
import {
  normalizeQuotePrintFees,
  quoteGrandTotal,
  quoteDownPaymentDue,
  quotePaymentsTotal,
} from "../lib/shop-model.mjs";

function arg(name, fallback = "") {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

async function loadPayload() {
  if (process.argv.includes("--env-file")) {
    const { readFile: rf } = await import("node:fs/promises");
    const env = await rf(".env.local", "utf8");
    const get = (k) => {
      const m = env.match(new RegExp("^" + k + "=(.*)$", "m"));
      return m ? m[1].trim().replace(/^["']|["']$/g, "") : "";
    };
    const url = get("POSTGRES_URL_NON_POOLING") || get("POSTGRES_URL");
    if (!url) {
      console.error("no POSTGRES_URL in .env.local");
      process.exit(1);
    }
    const pg = (await import("pg")).default;
    const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
    await client.connect();
    try {
      const { rows } = await client.query("select payload, revision from app_state where id = 'shared'");
      if (!rows.length) return { label: "live", payload: null, revision: 0 };
      return { label: "live (read only)", payload: rows[0].payload, revision: Number(rows[0].revision) };
    } finally {
      await client.end();
    }
  }

  const base = arg("--url");
  if (base) {
    const origin = base.replace(/\/+$/, "");
    const res = await fetch(`${origin}/api/state`, { headers: { "x-kmlabs-code": arg("--code") } });
    if (!res.ok) {
      console.error(`could not read ${origin}/api/state: ${res.status}`);
      process.exit(1);
    }
    const { state, revision } = await res.json();
    return { label: origin, payload: state, revision };
  }

  const raw = await readFile("test-data/shop-copy.json", "utf8").catch(() => "");
  if (!raw.trim()) {
    console.error("no seed at test-data/shop-copy.json — pass --url or --env-file");
    process.exit(1);
  }
  const parsed = JSON.parse(raw);
  return { label: "test-data/shop-copy.json", payload: parsed.payload, revision: Number(parsed.revision) || 0 };
}

const isBlank = (p) => {
  if (!p) return true;
  const a = p.amount;
  if (a === "" || a == null) return true;
  return Number(a) === 0;
};

const { label, payload, revision } = await loadPayload();
if (!payload) {
  console.log(`${label}: no app_state row`);
  process.exit(0);
}

const quotes = Array.isArray(payload.quotes) ? payload.quotes : [];
/* The fee is part of the paper: stamp in memory, or a record written before it
   reads ₱15 low per custom row. The source is never written. */
for (const q of quotes) if (q) normalizeQuotePrintFees(q, payload.texts);
console.log(`source   : ${label}`);
console.log(`revision : ${revision}`);
console.log(`quotes   : ${quotes.length}`);
console.log("");

const r1 = [];   // blank row above a row with value
const r3 = [];   // trailing blank row (should be impossible once saved)
const r2 = [];   // sum already reaches total, yet more than one row
const testWithRows = [];

for (const q of quotes) {
  if (!q) continue;
  const rows = Array.isArray(q.payments) ? q.payments : [];
  if (!rows.length) continue;
  const tag = `${q.number || q.id}`;
  const isTest = q.isTest === true;
  const mark = isTest ? "  [TEST]" : "";
  if (isTest) testWithRows.push(`${tag} has ${rows.length} row(s)`);

  /* R1 — a blank row followed by any row carrying money. */
  for (let i = 0; i < rows.length; i++) {
    if (!isBlank(rows[i])) continue;
    const later = rows.slice(i + 1).some((p) => !isBlank(p));
    if (later) {
      r1.push({
        tag, mark, buyer: q.buyer || "",
        rows: rows.map((p) => (isBlank(p) ? "blank" : p.amount)),
      });
      break;
    }
  }

  /* R3 — a blank at the end. Saving compacts these, so any stored one predates
     the compaction or was written around it. */
  const last = rows[rows.length - 1];
  if (isBlank(last) && rows.length > 1) {
    r3.push({ tag, mark, rows: rows.map((p) => (isBlank(p) ? "blank" : p.amount)) });
  }

  /* R2 — more than one row where the money already covers the total, i.e. the
     editor would now refuse to have added the second. */
  if (rows.length > 1) {
    const paid = quotePaymentsTotal(q);
    const total = quoteGrandTotal(q);
    if (paid >= total - 0.005) {
      r2.push({ tag, mark, paid, total, rows: rows.map((p) => (isBlank(p) ? "blank" : p.amount)) });
    }
  }
}

const section = (title, list, fmt) => {
  console.log(`${title}: ${list.length}`);
  for (const item of list) console.log(`   ${fmt(item)}`);
  if (list.length) console.log("");
};

section("R1 BLOCKING — blank row above a row with value", r1,
  (x) => `${x.tag}${x.mark}  ${String(x.buyer).slice(0, 22)}  rows: ${x.rows.join(" | ")}`);

section("R3 TRAILING BLANK — would be dropped on next save", r3,
  (x) => `${x.tag}${x.mark}  rows: ${x.rows.join(" | ")}`);

section("R2 MULTI-ROW ALREADY COVERING TOTAL", r2,
  (x) => `${x.tag}${x.mark}  paid ${x.paid} of ${x.total}  rows: ${x.rows.join(" | ")}`);

console.log(`test quotes with payment rows: ${testWithRows.length}`);
for (const line of testWithRows) console.log("   " + line);
console.log("");
console.log(`DP due example (for reference): first target's DP = ${quotes.filter((q) => q && Array.isArray(q.payments) && q.payments.length).map((q) => quoteDownPaymentDue(q))[0] ?? "n/a"}`);
