/* Read-only questions about a shop record, answered in one call.

   Why this exists: every costing or catalogue change needs the same handful of
   questions answered before and after — what does the book cost and what is it
   made of, which quote lines have a recorded cost and which do not, do the
   Customers cards actually add up, and what fields exist on an entity. Answering
   them by hand meant writing a throwaway script, reading a 200 KB JSON blob, and
   deleting the script again for each question.

   Every figure here comes from `lib/shop-model.mjs`, the same code the app runs.
   That is deliberate and it is also the limit of what this can prove: it reports
   what the model computes, so it cannot catch a bug in the model. The one thing
   it does check independently is arithmetic that must close — `reconcile`
   re-adds the parts and fails if they do not match the whole.

   Never writes, and never opens a database. It reads a copy exported by
   `npm run db:copy`, so pointing it at the live shop is not possible by
   construction rather than by a guard that could be bypassed.

     npm run inspect -- costs
     npm run inspect -- lines
     npm run inspect -- reconcile
     npm run inspect -- fields */

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  batchPlan,
  deriveRates,
  lineCostIsSnapshotted,
  materialRequirementsFor,
  nonNeg,
  normalizeQuotePrintFees,
  parseDurationText,
  parseMaterialText,
  pieceCost,
  quoteCustomPrintTotal,
  quoteDownPaymentBase,
  quoteFeesTotal,
  quoteGrandTotal,
  quoteLineCost,
  quoteLineTotal,
  quoteProfitSummary,
  quotesForCustomerBook,
  specialRequestRows,
} from "../lib/shop-model.mjs";

const DEFAULT_FILE = "test-data/shop-copy.json";

/* ---------------- small formatting helpers ---------------- */

const money = (n) => "₱" + Number(n || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (n, d = 2) => Number(n || 0).toFixed(d);
const pad = (s, w) => String(s).padEnd(w);
const padL = (s, w) => String(s).padStart(w);

function heading(text) {
  return "\n" + text + "\n" + "─".repeat(Math.max(text.length, 40));
}

function table(rows, aligns) {
  if (!rows.length) return "  (none)";
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i]).length)));
  return rows
    .map((row, r) =>
      "  " + row.map((cell, i) => (aligns && aligns[i] === "r" ? padL(cell, widths[i]) : pad(cell, widths[i]))).join("  ")
    )
    .join("\n");
}

/* ---------------- reading the record ---------------- */

async function loadRecord(file) {
  const path = resolve(file);
  let raw;
  try {
    raw = JSON.parse(await readFile(path, "utf8"));
  } catch (e) {
    throw new Error(`cannot read ${path}: ${e.message}\nRun \`npm run db:copy\` first, or pass a file as the second argument.`);
  }
  /* `db:copy` writes { payload, revision }; a hand-exported record is the payload
     itself. Accepting both means the file can be either without a flag. */
  const payload = raw && raw.payload && typeof raw.payload === "object" ? raw.payload : raw;
  if (!payload || !Array.isArray(payload.quotes)) {
    throw new Error(`${path} does not look like a shop record: no quotes array`);
  }
  return { payload, path, revision: raw && raw.revision };
}

function makeContext(payload) {
  const products = Array.isArray(payload.products) ? payload.products.filter(Boolean) : [];
  const quotes = Array.isArray(payload.quotes) ? payload.quotes.filter(Boolean) : [];
  const findProduct = (id) => products.find((p) => p && p.id === id) || null;
  /* The fee is part of the paper: stamp in memory, or a record written before it
     reads ₱15 low per custom row. The copy on disk is never written. */
  quotes.forEach((q) => normalizeQuotePrintFees(q, payload.texts));
  return { payload, products, quotes, findProduct, rates: deriveRates(payload.inputs || {}) };
}

/* The per-piece extras, summed the way `pieceCost` sums them. Repeated here
   rather than imported because the model keeps that helper private; if the two
   ever disagree, `reconcile` catches it. */
function extrasOf(product) {
  const other = Array.isArray(product.otherCosts) && product.otherCosts.length
    ? product.otherCosts.reduce((a, l) => a + nonNeg(l && l.amount), 0)
    : nonNeg(product.other);
  return nonNeg(product.design) + nonNeg(product.hardware) + nonNeg(product.finishing)
    + nonNeg(product.packaging) + other;
}

/* ---------------- costs ---------------- */

function cmdCosts(ctx) {
  const out = [];
  out.push(heading("RATES"));
  const rates = ctx.rates;
  out.push(`  waste ${num(rates.wastePct, 1)}%   failure ${num(rates.failurePct, 1)}%   electricity ${money(rates.kwh)}/kWh`);
  for (const f of rates.filaments || []) out.push(`  ${pad(f.name, 34)} ${money(f.perGram).padStart(9)}/g   (waste applied)`);
  for (const p of rates.printers || []) out.push(`  ${pad(p.name, 34)} ${money(p.perHour).padStart(9)}/h`);

  out.push(heading("UNIT COST PER PRODUCT"));
  const rows = [["product", "batch", "unit cost", "material", "machine", "labor", "failure", "extras"]];
  for (const product of ctx.products) {
    const c = pieceCost(product, rates);
    const plan = batchPlan(product);
    if (!c || c.totalLoss) {
      rows.push([product.name, `${plan.successful}/${plan.planned}`, "total loss", money(c && c.batchCost), "", "", "", ""]);
      continue;
    }
    rows.push([
      product.name,
      `${plan.successful}/${plan.planned}`,
      money(c.cost),
      money(c.material),
      money(c.machine),
      money(c.labor),
      money(c.failure),
      money(extrasOf(product)),
    ]);
  }
  out.push(table(rows, ["l", "l", "r", "r", "r", "r", "r", "r"]));

  out.push(heading("THE BOOK"));
  const book = quotesForCustomerBook(ctx.quotes);
  const summary = quoteProfitSummary(book, ctx.findProduct, rates);
  out.push(`  orders ${summary.count}   value ${money(summary.value)}   cost ${money(summary.cost)}   profit ${money(summary.profit)}`);
  out.push(`  lines: ${summary.live} at today's rates · ${summary.estimated} estimated · `
    + `${summary.recovered} from quoted production · ${summary.uncosted} with no cost`);

  /* The split below re-adds each line's own components, which is the part a
     single total cannot show: which of the five inputs the money went to.

     A line with a costSnapshot is already settled on the card. Restating it
     from today's pieceCost would invent a different total, so those lines stay
     opaque under `recorded` and the sum still equals the card. */
  const byCat = { material: 0, machine: 0, labor: 0, failure: 0, extras: 0, recovered: 0, recorded: 0 };
  for (const q of book) {
    for (const line of q.lines || []) {
      const qty = Math.max(0, Number(line && line.qty) || 0);
      if (qty <= 0) continue;
      const product = ctx.findProduct(line.productId);
      if (!product) {
        if (parseMaterialText(line && line.production).length) byCat.recovered += quoteLineCost(line, null, rates);
        continue;
      }
      if (lineCostIsSnapshotted(line)) {
        byCat.recorded += quoteLineCost(line, product, rates);
        continue;
      }
      const c = pieceCost(product, rates);
      if (!c || c.totalLoss) { byCat.material += quoteLineCost(line, product, rates); continue; }
      byCat.material += c.material * qty;
      byCat.machine += c.machine * qty;
      byCat.labor += c.labor * qty;
      byCat.failure += c.failure * qty;
      byCat.extras += extrasOf(product) * qty;
    }
  }
  out.push(heading("WHAT THE COST IS MADE OF"));
  const split = [["material", "machine", "labor", "failure", "extras", "recovered-from-text", "recorded"]];
  split.push([
    money(byCat.material), money(byCat.machine), money(byCat.labor), money(byCat.failure),
    money(byCat.extras), money(byCat.recovered), money(byCat.recorded),
  ]);
  out.push(table(split, ["r", "r", "r", "r", "r", "r", "r"]));
  const sum = Object.values(byCat).reduce((a, b) => a + b, 0);
  out.push(`\n  sum ${money(sum)}   vs card ${money(summary.cost)}   ${Math.abs(sum - summary.cost) < 0.005 ? "match" : "MISMATCH"}`);
  return out.join("\n");
}

/* ---------------- lines ---------------- */

function costingState(ctx, line) {
  if (lineCostIsSnapshotted(line)) {
    return line.costSnapshot && line.costSnapshot.estimated === true ? "estimated" : "recorded";
  }
  const product = ctx.findProduct(line && line.productId);
  if (product) return "today's rates";
  if (parseMaterialText(line && line.production).length) return "from text";
  return "no cost";
}

function cmdLines(ctx) {
  const book = quotesForCustomerBook(ctx.quotes);
  const rows = [["order", "line", "state", "qty", "unit price", "line total", "line cost", "margin"]];
  const counts = {};
  const byOrder = new Map();

  for (const q of book) {
    for (const line of q.lines || []) {
      const qty = Math.max(0, Number(line && line.qty) || 0);
      if (qty <= 0) continue;
      const state = costingState(ctx, line);
      counts[state] = (counts[state] || 0) + 1;
      const product = ctx.findProduct(line.productId);
      const cost = quoteLineCost(line, product, ctx.rates);
      const total = quoteLineTotal(line);
      byOrder.set(q, (byOrder.get(q) || 0) + 1);
      rows.push([
        String(q.number || q.id || "").slice(0, 12),
        String(line.name || "").slice(0, 42),
        state,
        String(qty),
        money(line.unitPrice),
        money(total),
        money(cost),
        money(total - cost),
      ]);
    }
  }

  const out = [heading("LINES IN THE BOOK")];
  out.push(table(rows, ["l", "l", "l", "r", "r", "r", "r", "r"]));
  out.push(heading("COUNT BY COSTING STATE"));
  out.push(table([["state", "lines"], ...Object.entries(counts).map(([k, v]) => [k, String(v)])], ["l", "r"]));

  /* A product id that is gone but is not on the tombstone list is worth seeing:
     it means the record lost a product without recording the deletion. */
  const tombstones = new Set(Array.isArray(ctx.payload.deletedProductIds) ? ctx.payload.deletedProductIds : []);
  const orphaned = [];
  for (const q of book) {
    for (const line of q.lines || []) {
      if (!line || !line.productId) continue;
      if (ctx.findProduct(line.productId)) continue;
      if (tombstones.has(line.productId)) continue;
      orphaned.push([String(q.number || q.id || "").slice(0, 12), String(line.name || "").slice(0, 42), line.productId]);
    }
  }
  if (orphaned.length) {
    out.push(heading("LINES POINTING AT A PRODUCT THAT IS GONE AND NOT TOMBSTONED"));
    out.push(table([["order", "line", "product id"], ...orphaned]));
  }
  return out.join("\n");
}

/* ---------------- reconcile ---------------- */

/* The four Customers cards have to be one consistent story. Nothing in the app
   asserts that; it is a property of how the numbers happen to be derived. This
   re-adds the parts the way a reader would with a calculator and fails loudly if
   they do not close. */
function cmdReconcile(ctx) {
  const book = quotesForCustomerBook(ctx.quotes);
  const summary = quoteProfitSummary(book, ctx.findProduct, ctx.rates);
  const checks = [];

  let lines = 0, specials = 0, prints = 0, fees = 0, grand = 0, downBase = 0;
  for (const q of book) {
    for (const line of q.lines || []) lines += quoteLineTotal(line);
    for (const s of specialRequestRows(q)) specials += nonNeg(s && s.amount);
    prints += quoteCustomPrintTotal(q);
    fees += quoteFeesTotal(q);
    grand += quoteGrandTotal(q);
    downBase += quoteDownPaymentBase(q);
  }

  checks.push({
    name: "value = lines + special requests + custom print + fees",
    lhs: summary.value,
    rhs: lines + specials + prints + fees,
    detail: `lines ${money(lines)} + requests ${money(specials)} + print ${money(prints)} + fees ${money(fees)}`,
  });
  checks.push({
    name: "grand total = down-payment base + fees",
    lhs: grand,
    rhs: downBase + fees,
    detail: `base ${money(downBase)} + fees ${money(fees)}`,
  });
  checks.push({
    name: "profit = value − cost",
    lhs: summary.profit,
    rhs: summary.value - summary.cost,
    detail: `${money(summary.value)} − ${money(summary.cost)}`,
  });

  /* Per-line cost must sum to the card. This is the check that catches a line
     being costed for its own row but skipped by the summary, or the reverse. */
  let costSum = 0;
  for (const q of book) {
    for (const line of q.lines || []) {
      const qty = Math.max(0, Number(line && line.qty) || 0);
      if (qty <= 0) continue;
      costSum += quoteLineCost(line, ctx.findProduct(line.productId), ctx.rates);
    }
  }
  checks.push({
    name: "sum of line costs = cost card",
    lhs: summary.cost,
    rhs: costSum,
    detail: "every line, costed the way its own row is",
  });

  const rows = [["check", "result", "difference", "detail"]];
  let failed = 0;
  for (const c of checks) {
    const ok = Math.abs(c.lhs - c.rhs) < 0.005;
    if (!ok) failed++;
    rows.push([c.name, ok ? "ok" : "MISMATCH", ok ? "—" : money(c.lhs - c.rhs), c.detail]);
  }

  const out = [heading("RECONCILIATION")];
  out.push(table(rows, ["l", "l", "r", "l"]));
  out.push("");
  out.push(`  ${failed ? `${failed} check(s) failed` : "all checks pass"}`);
  return { text: out.join("\n"), ok: failed === 0 };
}

/* ---------------- fields ---------------- */

/* Which keys each entity actually carries, and how many rows carry them. Written
   for schema work: a field that exists on one quote in twenty is either a legacy
   leftover or a newer feature, and the difference matters before changing a merge
   rule. */
function cmdFields(ctx) {
  const inventory = (label, rows) => {
    const seen = new Map();
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      for (const key of Object.keys(row)) {
        const value = row[key];
        const type = Array.isArray(value) ? "array" : value === null ? "null" : typeof value;
        if (!seen.has(key)) seen.set(key, { types: new Set(), count: 0 });
        const entry = seen.get(key);
        entry.types.add(type);
        entry.count += 1;
      }
    }
    const out = [heading(`${label.toUpperCase()}  (${rows.length} rows)`)];
    const table0 = [["field", "present", "types"]];
    for (const [key, meta] of [...seen.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const pct = rows.length ? Math.round((meta.count / rows.length) * 100) : 0;
      table0.push([key, `${meta.count}/${rows.length}  ${pct}%`, [...meta.types].join("|")]);
    }
    out.push(table(table0, ["l", "r", "l"]));
    return out.join("\n");
  };

  const allLines = [];
  for (const q of ctx.quotes) for (const line of q.lines || []) if (line) allLines.push(line);

  return [
    inventory("products", ctx.products),
    inventory("quote lines", allLines),
    inventory("quotes", ctx.quotes),
    inventory("inputs", [ctx.payload.inputs || {}]),
  ].join("\n");
}

/* ---------------- entry point ---------------- */

const COMMANDS = { costs: cmdCosts, lines: cmdLines, reconcile: cmdReconcile, fields: cmdFields };

function usage() {
  return [
    "Usage: npm run inspect -- <command> [file]",
    "",
    "  costs      unit cost per product, and what the whole book's cost is made of",
    "  lines      every line in the book by costing state, with margin",
    "  reconcile  assert the Customers cards add up; exits 1 if they do not",
    "  fields     which keys each entity carries, for schema work",
    "",
    `  file       a record exported by \`npm run db:copy\` (default ${DEFAULT_FILE})`,
    "",
    "Read-only. It never writes and never opens a database.",
  ].join("\n");
}

async function main() {
  const [command, file] = process.argv.slice(2);
  if (!command || command === "--help" || command === "-h" || !COMMANDS[command]) {
    console.log(usage());
    process.exit(command && !COMMANDS[command] && command !== "--help" && command !== "-h" ? 1 : 0);
  }

  let record;
  try {
    record = await loadRecord(file || DEFAULT_FILE);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }

  const ctx = makeContext(record.payload);
  const result = COMMANDS[command](ctx);
  const text = typeof result === "string" ? result : result.text;
  console.log(text);
  if (typeof result === "object" && result.ok === false) process.exit(1);
}

main().catch((e) => {
  console.error(e && e.stack ? e.stack : e);
  process.exit(1);
});
