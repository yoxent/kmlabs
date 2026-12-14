import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  todayISO,
  normalizeCostSnapshot,
  normalizeCostBasis,
  normalizeCostHistory,
  normalizeQtyOverflow,
  normalizeLineColors,
  normalizeQuoteLine,
  normalizeQuote,
  lineDiscountText,
} from "../lib/quote-model.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const FIXED_DAY = "2026-06-15";
let seq = 0;
function stubUid(prefix) {
  seq += 1;
  return prefix + "-" + seq;
}

test("todayISO formats local Y-M-D with zero-padded month and day", () => {
  assert.equal(todayISO(new Date(2026, 5, 15)), "2026-06-15");
  assert.equal(todayISO(new Date(2026, 0, 5)), "2026-01-05");
});

test("normalizeQuoteLine mints an id when missing and keeps colour + cost shape", () => {
  seq = 0;
  const line = normalizeQuoteLine(
    {
      productId: "p1",
      name: "Case",
      qty: 2,
      unitPrice: 100,
      colors: [{ part: "Case", materialId: "m1", colorId: "c1", name: "Red", hex: "#ff0000" }],
      costSnapshot: {
        productId: "p1",
        unitCost: 12.5,
        totalLoss: false,
        at: "2026-01-01T00:00:00.000Z",
        basis: { kwh: 10.5, perHour: 20 },
      },
    },
    stubUid,
  );
  assert.equal(line.id, "l-1");
  assert.equal(line.productId, "p1");
  assert.equal(line.qty, 2);
  assert.deepEqual(line.colors, [
    { part: "Case", materialId: "m1", colorId: "c1", name: "Red", hex: "#ff0000" },
  ]);
  assert.equal(line.costSnapshot.unitCost, 12.5);
  assert.equal(line.costSnapshot.basis.kwh, 10.5);
});

test("normalizeQuote keeps customerId, payments ledger, and printsAt", () => {
  seq = 0;
  const q = normalizeQuote(
    {
      id: "q-keep",
      number: "KM00007",
      date: "2026-03-01",
      buyer: "Ana",
      customerId: " cust-1 ",
      lines: [{ id: "l1", productId: "p1", name: "Case", qty: 1, unitPrice: 50 }],
      payments: [{ id: "pay1", amount: 25, date: "2026-03-02" }],
      completedPrints: ["part|Red||"],
      printsAt: { "part|Red||": "2026-03-03T12:00:00.000Z" },
      orderStatus: "Sent to buyer",
      payStatus: "Paid",
    },
    stubUid,
    FIXED_DAY,
  );
  assert.equal(q.id, "q-keep");
  assert.equal(q.customerId, "cust-1");
  assert.equal(q.orderStatus, "Quote Sent");
  /* The load keeps the stored word: ₱25 of a ₱50 paper reads DP paid to the
     badge, but the record says what the shop said. */
  assert.equal(q.payStatus, "Fully Paid", "the stored word stands");
  assert.ok(Array.isArray(q.payments));
  assert.equal(q.payments.length, 1);
  assert.deepEqual(q.completedPrints, ["part|Red||"]);
  assert.equal(q.printsAt["part|Red||"], "2026-03-03T12:00:00.000Z");
});

test("normalizeQuote fills a missing date from the injected today", () => {
  seq = 0;
  const q = normalizeQuote({ buyer: "X", lines: [] }, stubUid, FIXED_DAY);
  assert.equal(q.date, FIXED_DAY);
  assert.match(q.id, /^q-/);
});

test("normalizeQuote lifts legacy per-line rushFee onto the quote once", () => {
  seq = 0;
  const q = normalizeQuote(
    {
      id: "q1",
      number: "KM00001",
      date: FIXED_DAY,
      rushFee: 10,
      lines: [
        { id: "l1", productId: "p1", name: "A", qty: 1, unitPrice: 1, rushFee: 5 },
        { id: "l2", productId: "p1", name: "B", qty: 1, unitPrice: 1, rushFee: 7 },
      ],
    },
    stubUid,
    FIXED_DAY,
  );
  assert.equal(q.rushFee, 22);
  assert.equal(q.lines[0].rushFee, undefined);
});

test("lineDiscountText formats percent and amount scopes", () => {
  assert.equal(lineDiscountText({ discountMode: "pct", discountPct: 10 }), "10%");
  assert.equal(
    lineDiscountText({ discountMode: "amount", discountAmount: 5, discountScope: "piece" }),
    "−₱5.00 each",
  );
  assert.equal(
    lineDiscountText({ discountMode: "amount", discountAmount: 5, discountScope: "total" }),
    "−₱5.00",
  );
  assert.equal(lineDiscountText({ discountMode: "pct", discountPct: 0 }), "—");
});

test("cost / colour / overflow helpers drop malformed input", () => {
  assert.equal(normalizeCostSnapshot(null), undefined);
  assert.equal(normalizeCostSnapshot({ productId: "p1", unitCost: -1, at: "t" }), undefined);
  assert.deepEqual(normalizeCostBasis({ kwh: 1.234, wastePct: 0 }), { kwh: 1.23 });
  assert.deepEqual(normalizeCostHistory([{ productId: "p1", unitCost: 1, at: "t" }]).length, 1);
  assert.equal(normalizeQtyOverflow({ wanted: 5, allowed: 5, total: 10 }), undefined);
  assert.deepEqual(normalizeQtyOverflow({ wanted: 12, allowed: 10, total: 10, wayId: "w1" }), {
    wayId: "w1",
    wanted: 12,
    allowed: 10,
    total: 10,
  });
  assert.deepEqual(normalizeLineColors([{ part: "A", hex: "not-a-hex" }]), []);
  assert.deepEqual(normalizeLineColors([{ part: "A", hex: "#abc" }]), [
    { part: "A", materialId: "", colorId: "", name: "#aabbcc", hex: "#aabbcc" },
  ]);
});

test("quote-model does not re-export print-text helpers (name collision with quote-print)", async () => {
  const src = await readFile(join(root, "lib/quote-model.mjs"), "utf8");
  assert.doesNotMatch(src, /export function normalizePrintTexts/);
  assert.doesNotMatch(src, /export function migrateLegacyPrintText/);
  const mod = await import("../lib/quote-model.mjs");
  assert.equal("normalizePrintTexts" in mod, false);
  assert.equal("migrateLegacyPrintText" in mod, false);
});

test("blob no longer owns normalizeQuote / todayISO / lineDiscountText", async () => {
  const html = await readFile(join(root, "webapp/index.html"), "utf8");
  assert.doesNotMatch(html, /function todayISO\s*\(/);
  assert.doesNotMatch(html, /function normalizeQuote\s*\(/);
  assert.doesNotMatch(html, /function normalizeQuoteLine\s*\(/);
  assert.doesNotMatch(html, /function lineDiscountText\s*\(/);
  assert.doesNotMatch(html, /function normalizeCostSnapshot\s*\(/);
  assert.doesNotMatch(html, /function normalizeLineColors\s*\(/);
  assert.doesNotMatch(html, /function normalizeQtyOverflow\s*\(/);
  assert.match(html, /normalizeQuote:\s*function\s*\(q\)\s*\{\s*return normalizeQuote\(q,\s*uid\);/);
  assert.match(html, /normalizeQuote\([^)]+,\s*uid\)/);
});
