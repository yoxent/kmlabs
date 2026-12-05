import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { applyStatusProgression, deriveRates } from "../lib/shop-model.mjs";
import { createUi } from "../lib/presentation-state.mjs";
import { customersView } from "../lib/view-customers.mjs";

const PLA = { id: "pla", name: "PLA", pricePerKg: 1000, density: 1.24 };
const rates = deriveRates({ filaments: [PLA] });

function baseOpts(overrides) {
  return {
    findProduct: () => null,
    rates,
    todayYm: "2025-12",
    lineColorParts: () => [],
    ...overrides,
  };
}

function openQuote(id, buyer) {
  return {
    id,
    buyer: buyer || "Buyer",
    number: "KM00001",
    date: "2025-12-01",
    lines: [{ qty: 1, unitPrice: 100, productId: "", production: "" }],
    orderStatus: "Pending",
    payStatus: "Pending",
    deliveryStatus: "Pending",
  };
}

function completedQuote(id, buyer) {
  return {
    ...openQuote(id, buyer),
    orderStatus: "Quote Sent",
    payStatus: "Fully Paid",
    deliveryStatus: "Delivered",
    productionStatus: "Done",
  };
}

test("view-customers exports only customersView", async () => {
  const src = await readFile(new URL("../lib/view-customers.mjs", import.meta.url), "utf8");
  const exports = [...src.matchAll(/^export (?:async )?(?:function|const|let|var|class) ([A-Za-z0-9_$]+)/gm)].map(
    (m) => m[1],
  );
  assert.deepEqual(exports, ["customersView"]);
});

test("view-customers documents intentional local helper copies", async () => {
  const src = await readFile(new URL("../lib/view-customers.mjs", import.meta.url), "utf8");
  assert.match(src, /keep aligned/i);
  assert.match(src, /function isCompleted\(/);
});

test("view-customers takes socials from quotation-social", async () => {
  const src = await readFile(new URL("../lib/view-customers.mjs", import.meta.url), "utf8");
  assert.match(src, /from "\.\/quotation-social\.mjs"/);
  assert.doesNotMatch(src, /SOCIAL_PLATFORMS/);
  assert.doesNotMatch(src, /function quoteSocialList\(/);
  assert.match(src, /quoteSocialList\(q, \{ blankWhenEmpty: false \}\)/);
});

test("empty book → empty.kind none and no rows", () => {
  const ui = createUi();
  const snap = customersView({ quotes: [], current: null, inputs: { filaments: [PLA] } }, ui, baseOpts());
  assert.equal(snap.empty?.kind, "none");
  assert.equal(snap.rows.length, 0);
  assert.equal(snap.summary.count, 0);
  assert.equal(snap.month, null);
});

test("one open quote → one row, summary labels, empty null", () => {
  const ui = createUi();
  const q = openQuote("q1", "Ada");
  const snap = customersView({ quotes: [q], current: null, inputs: { filaments: [PLA] } }, ui, baseOpts());
  assert.equal(snap.rows.length, 1);
  assert.equal(snap.empty, null);
  assert.equal(snap.summary.count, 1);
  assert.equal(snap.summary.totalLabel, "₱100.00");
  assert.equal(snap.rows[0].buyer, "Ada");
  assert.equal(snap.rows[0].settled, false);
});

test("hide completed filters settled rows and counts hidden", () => {
  const ui = createUi();
  ui.custShowCompleted = false;
  const snap = customersView(
    { quotes: [openQuote("q-open"), completedQuote("q-done", "Done buyer")], current: null, inputs: { filaments: [PLA] } },
    ui,
    baseOpts(),
  );
  assert.equal(snap.rows.length, 1);
  assert.equal(snap.rows[0].id, "q-open");
  assert.equal(snap.hiddenCompletedCount, 1);
});

test("search miss with only completed match → hidden-match empty state", () => {
  const ui = createUi();
  ui.custSearch = "done buyer";
  ui.custShowCompleted = false;
  const snap = customersView(
    { quotes: [openQuote("q-open", "Other"), completedQuote("q-done", "Done buyer")], current: null, inputs: { filaments: [PLA] } },
    ui,
    baseOpts(),
  );
  assert.equal(snap.rows.length, 0);
  assert.equal(snap.empty?.kind, "hidden-match");
  assert.equal(snap.empty?.hiddenMatch, 1);
  assert.equal(snap.empty?.cta, "show-completed");
});

test("month book with DP-paid stamps → options and selectedKey", () => {
  const ui = createUi();
  const line = { qty: 1, unitPrice: 50, productId: "", production: "" };
  const withDp = {
    id: "q-dp",
    buyer: "Month",
    lines: [line],
    statusDates: applyStatusProgression({}, "payment", "DP paid", "2025-11-15"),
  };
  ui.custDpMonthKey = "2025-11";
  const snap = customersView(
    { quotes: [withDp], current: null, inputs: { filaments: [PLA] } },
    ui,
    baseOpts({ todayYm: "2025-12" }),
  );
  assert.ok(snap.month);
  assert.ok(snap.month.options.length > 0);
  assert.equal(snap.month.selectedKey, "2025-11");
  assert.equal(snap.month.count, 1);
});

test("view-customers takes its status tone from status-tone", async () => {
  const src = await readFile(new URL("../lib/view-customers.mjs", import.meta.url), "utf8");
  assert.match(src, /from "\.\/status-tone\.mjs"/);
  assert.doesNotMatch(src, /function statusTone\(/);
});

test("module source has no DOM APIs", async () => {
  const src = await readFile(new URL("../lib/view-customers.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(src, /\bdocument\b/);
  assert.doesNotMatch(src, /\binnerHTML\b/);
  assert.doesNotMatch(src, /\bgetElementById\b/);
});