import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  applyStatusProgression,
  customerBookByDpMonth,
  deriveRates,
  monthMoneyByKey,
  quoteSalesByDpMonth,
} from "../lib/shop-model.mjs";
import { productionMetrics } from "../lib/view-production.mjs";
import { ordersView } from "../lib/view-orders.mjs";
import { stockTally, warnGramsOf } from "../lib/domain-inventory.mjs";
import {
  attentionCount,
  filamentColors,
  monthSeries,
  openOrderTally,
  overviewMetrics,
  productLaborWarnings,
  recentActivity,
  shiftMonthKey,
  topProductsByMonth,
} from "../lib/overview-metrics.mjs";

const PLA = { id: "pla", name: "PLA", pricePerKg: 1000, density: 1.24 };
const rates = deriveRates({ filaments: [PLA] });
const products = [
  { id: "p1", name: "Case", laborCost: 20 },
  { id: "p2", name: "Stand", laborCost: 0 },
];
const findProduct = (id) => products.find((p) => p.id === id) || null;

function paid(dates) {
  return applyStatusProgression({}, "payment", "DP paid", dates);
}

function quote(over) {
  return {
    id: "q1",
    buyer: "Ada",
    number: "KM00001",
    lines: [{ id: "l1", qty: 2, unitPrice: 1000, productId: "p1", deliveryDate: "2026-12-20" }],
    orderStatus: "Pending",
    payStatus: "Pending",
    deliveryStatus: "Pending",
    deliveryDate: "2026-12-20",
    statusDates: {},
    savedAt: "2026-12-05T10:00:00.000Z",
    ...over,
  };
}

const NOV = quote({
  id: "q-nov",
  number: "KM00010",
  lines: [{ id: "l1", qty: 1, unitPrice: 1500, productId: "p1" }],
  statusDates: paid("2026-11-10"),
  savedAt: "2026-11-10T09:00:00.000Z",
});

const DEC = quote({
  id: "q-dec",
  number: "KM00011",
  statusDates: paid("2026-12-05"),
  payments: [{ id: "pay1", amount: 500, date: "2026-12-05" }],
});

const COMPLETED = quote({
  id: "q-done",
  number: "KM00012",
  orderStatus: "Quote Sent",
  payStatus: "Fully Paid",
  deliveryStatus: "Delivered",
  statusDates: paid("2026-10-02"),
});

test("a month's money has one owner: the Orders bucket, the Ads sales, the getter", () => {
  const quotes = [NOV, DEC, COMPLETED];
  const map = monthMoneyByKey(quotes, findProduct, rates);
  const sales = quoteSalesByDpMonth(quotes, findProduct, rates);
  const book = customerBookByDpMonth(quotes, findProduct, rates);
  const december = book.months.find((month) => month.key === "2026-12");
  assert.equal(sales["2026-12"], map["2026-12"].value);
  assert.equal(december.value, sales["2026-12"], "the Orders month and the Ads card agree");
  assert.equal(map["2026-12"].value, 2000);
});

test("a practice quote is never money", () => {
  const testQuote = quote({ id: "q-test", number: "KT00001", isTest: true, statusDates: paid("2026-12-05") });
  const map = monthMoneyByKey([testQuote], findProduct, rates);
  assert.equal(map["2026-12"], undefined);
  assert.equal(openOrderTally({ quotes: [testQuote] }).count, 0);
  assert.equal(openOrderTally({ quotes: [testQuote] }).value, 0);
});

test("open orders are the work that is not completed, and the money still owed", () => {
  const tally = openOrderTally({ quotes: [NOV, DEC, COMPLETED] });
  assert.equal(tally.count, 2, "the completed order is closed work");
  assert.equal(tally.value, 3500);
  assert.equal(tally.paid, 500);
  assert.equal(tally.unpaid, 3000);
});

test("attention counts the Orders chip rule, the delivered-short ledger and free labour", () => {
  const short = quote({
    id: "q-short",
    orderStatus: "Quote Sent",
    payStatus: "Pending",
    deliveryStatus: "Delivered",
    statusDates: paid("2026-12-07"),
  });
  const missingDate = quote({ id: "q-date", deliveryDate: "", lines: [] });
  const out = attentionCount({ quotes: [short, missingDate, COMPLETED], products }, { lineColorParts: () => [] });
  /* One order has no line at all, so it is the chip's count. The delivered-short
     order is open but reports no missing colour or text, so it stays out of the
     chip and is counted on its own line: the two figures are not the same rule. */
  assert.equal(out.orders, 1);
  assert.equal(out.deliveredShort, 1);
  assert.equal(out.products, 1, "only Stand has no labour cost");
  assert.equal(productLaborWarnings({ products }), 1);
});

test("the six-month series ends at today and keeps an empty month as a zero", () => {
  const rows = monthSeries(
    { quotes: [DEC], adWeeks: [{ id: "w1", start: "2026-12-02", end: "2026-12-08", amount: 250 }] },
    { todayISO: "2026-12-15", findProduct, rates },
  );
  assert.equal(rows.length, 6);
  assert.equal(rows[0].key, "2026-07");
  assert.equal(rows[5].key, "2026-12");
  assert.equal(rows[0].value, 0, "a month with nothing in it is still a row");
  assert.equal(rows[5].value, 2000);
  assert.equal(rows[5].ads, 250);
  assert.equal(rows[5].sharePct, 12.5);
  assert.equal(rows[5].label, "December 2026");
});

test("a month book built once is passed through, not built again", () => {
  const book = monthMoneyByKey([DEC], findProduct, rates);
  const rows = monthSeries({ quotes: [NOV] }, { todayISO: "2026-12-15", book });
  assert.equal(rows[5].value, 2000, "December comes from the passed book");
  assert.equal(rows[4].value, 0, "the state's November quote was not read again");
});

test("the ranking can read the quote list the book was built from", () => {
  const rows = topProductsByMonth({ quotes: [] }, "2026-12", { findProduct, quotes: [DEC] });
  assert.equal(rows[0].revenue, 2000);
  assert.equal(
    topProductsByMonth({ quotes: [NOV] }, "2026-12", { findProduct, quotes: [] }).length,
    0,
    "an empty list is respected, not replaced by the state's quotes",
  );
});

test("top products rank the month's line money and drop a deleted product's name", () => {
  const mixed = quote({
    id: "q-mix",
    statusDates: paid("2026-12-09"),
    lines: [
      { id: "l1", qty: 2, unitPrice: 1000, productId: "p1" },
      { id: "l2", qty: 3, unitPrice: 100, productId: "gone" },
    ],
  });
  const practice = quote({
    id: "q-practice",
    isTest: true,
    statusDates: paid("2026-12-09"),
    lines: [{ id: "l1", qty: 9, unitPrice: 9999, productId: "p1" }],
  });
  const rows = topProductsByMonth({ quotes: [mixed, practice] }, "2026-12", { findProduct });
  assert.equal(rows[0].name, "Case");
  assert.equal(rows[0].pieces, 2);
  assert.equal(rows[0].revenue, 2000);
  assert.equal(rows[1].revenue, 300);
  assert.ok(rows[0].sharePct > rows[1].sharePct);
  assert.equal(rows.reduce((sum, row) => sum + row.pieces, 0), 5, "the practice quote is not ranked");
});

test("activity is the dated records, newest first", () => {
  const activity = recentActivity({
    quotes: [DEC],
    invoices: [
      { id: "inv1", number: "INV00001", buyer: "Ada", issuedAt: "2026-12-10", total: 2000 },
    ],
    inventory: {
      movements: [
        { id: "m1", kind: "receive", at: "2026-12-11T08:00:00.000Z", materialName: "PLA", colorName: "Red", deltaGrams: 1000 },
        { id: "m2", kind: "consume", at: "2026-12-12T08:00:00.000Z", materialName: "PLA", colorName: "Red", deltaGrams: -50 },
      ],
    },
  }, 8);
  assert.equal(activity[0].kind, "receive", "the newest dated fact leads");
  assert.equal(activity[1].kind, "invoice");
  /* Same day: the saved order keeps a clock time, the payment row keeps only a
     day, so the timed record is the newer one. */
  assert.equal(activity[2].kind, "order");
  assert.equal(activity[3].kind, "payment");
  assert.equal(activity.length, 4, "a consume movement is not an activity of its own");
});

test("the attention card's Orders figure is the Orders list's flagged rows", () => {
  const short = quote({
    id: "q-short",
    orderStatus: "Quote Sent",
    payStatus: "Pending",
    deliveryStatus: "Delivered",
    statusDates: paid("2026-12-07"),
  });
  const missingDate = quote({ id: "q-date", deliveryDate: "", lines: [] });
  const state = { quotes: [short, missingDate, COMPLETED], products };
  const card = attentionCount(state, { lineColorParts: () => [] }).orders;
  const rows = ordersView(state, { custShowCompleted: false }, {
    findProduct,
    rates,
    lineColorParts: () => [],
  }).rows;
  const flagged = rows.filter((row) => row.issueCount > 0).length;
  assert.equal(card, flagged, "the chip and the rows read the same quoteIssues");
});

test("the money in a month is the Orders header's money, read from its owner", () => {
  const quotes = [NOV, DEC, COMPLETED];
  const metrics = overviewMetrics(
    { quotes, products, adWeeks: [], inputs: { filaments: [PLA] }, inventory: {} },
    { todayISO: "2026-12-15", findProduct, rates, lineColorParts: () => [] },
  );
  const owned = monthMoneyByKey(quotes, findProduct, rates);
  assert.equal(metrics.month.value, owned["2026-12"].value, "one owner: shop-model's buckets");
  assert.equal(metrics.month.value, quoteSalesByDpMonth(quotes, findProduct, rates)["2026-12"]);
  assert.equal(metrics.month.cost, owned["2026-12"].cost);
});

test("money in follows the first payment day, not the save day or a later payment", () => {
  const late = quote({
    id: "q-late",
    number: "KM00030",
    savedAt: "2026-11-28T10:00:00.000Z",
    statusDates: paid("2026-12-02"),
    payments: [
      { id: "p1", amount: 250, date: "2026-12-02" },
      { id: "p2", amount: 250, date: "2027-01-05" },
    ],
  });
  const map = monthMoneyByKey([late], findProduct, rates);
  assert.equal(map["2026-12"].value, 2000, "the whole order lands in its first payment month");
  assert.equal(map["2027-01"], undefined, "a later payment does not book the order again");
  assert.equal(map["2026-11"], undefined, "the save day is not the money day");
});

test("the plan's getters are exported here, the rest come from their one owner", async () => {
  const src = await readFile(new URL("../lib/overview-metrics.mjs", import.meta.url), "utf8");
  const exports = [...src.matchAll(/^export (?:async )?(?:function|const|let|var|class) ([A-Za-z0-9_$]+)/gm)].map(
    (m) => m[1],
  );
  assert.deepEqual(exports.sort(), [
    "attentionCount",
    "filamentColors",
    "monthSeries",
    "openOrderTally",
    "overviewMetrics",
    "productLaborWarnings",
    "recentActivity",
    "shiftMonthKey",
    "topProductsByMonth",
  ]);
  /* The plan's other three names stay with the rule they already belonged to,
     and the header says so. */
  assert.equal(typeof monthMoneyByKey, "function");
  assert.equal(typeof productionMetrics, "function");
  assert.equal(typeof stockTally, "function");
  assert.equal(typeof warnGramsOf, "function");
  assert.match(src, /monthMoneyByKey\s+shop-model\.mjs/);
  assert.match(src, /productionMetrics\s+view-production\.mjs/);
  assert.match(src, /stockTally\s+domain-inventory\.mjs/);
});

test("these metrics are numbers only: no labels, no money strings, no DOM", async () => {
  const src = await readFile(new URL("../lib/overview-metrics.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(src, /\u20b1/);
  assert.doesNotMatch(src, /\bmoney\s*\(/);
  assert.doesNotMatch(src, /\bnf\s*\(/);
  assert.doesNotMatch(src, /\bdocument\b|\bwindow\b|\blocalStorage\b|\binnerHTML\b/);
  /* The state-to-argument adapters are private: not a second place to read a figure. */
  for (const name of ["monthBook", "productionOf", "stockOf", "adBuckets", "adSpend"]) {
    assert.match(src, new RegExp("^function " + name + "\\(", "m"), name + " stays private");
  }
});

test("shiftMonthKey crosses a year without inventing a month", () => {
  assert.equal(shiftMonthKey("2026-01", -1), "2025-12");
  assert.equal(shiftMonthKey("2026-12", 1), "2027-01");
  assert.equal(shiftMonthKey("nope", -1), "");
});

test("overviewMetrics composes the cards from the same getters", () => {
  const metrics = overviewMetrics(
    {
      quotes: [NOV, DEC, COMPLETED],
      products,
      adWeeks: [{ id: "w1", start: "2026-12-02", end: "2026-12-08", amount: 250 }],
      inputs: { filaments: [PLA], capacityHoursPerDay: 8 },
      inventory: { warnGrams: 250, movements: [], skipped: [] },
    },
    { todayISO: "2026-12-15", findProduct, rates, lineColorParts: () => [] },
  );
  assert.equal(metrics.monthKey, "2026-12");
  assert.equal(metrics.month.value, 2000);
  assert.equal(metrics.lastMonth.value, 1500);
  assert.equal(metrics.openOrders.count, 2);
  assert.equal(metrics.months.length, 6);
  assert.equal(metrics.ads.total, 250);
  assert.equal(metrics.ads.sharePct, 12.5);
  assert.deepEqual(metrics.stock, { tracked: 0, in: 0, low: 0, out: 0 });
  assert.ok(metrics.production.waiting >= 0);
});

/* ---------- the filament the book uses most ---------- */

/* Two spools, four PLA+ colours and one PETG colour, so the ranking can be told
   apart from the list order and from a tie. */
const SPOOLS = [
  {
    id: "f-pla",
    name: "PLA+",
    netGrams: 1000,
    colors: [
      { id: "c-black", name: "Black", hex: "#111111" },
      { id: "c-white", name: "White", hex: "#FFFFFF" },
      { id: "c-red", name: "Red", hex: "#CC2222" },
      { id: "c-blue", name: "Blue", hex: "#2244CC" },
    ],
  },
  {
    id: "f-petg",
    name: "PETG",
    netGrams: 1000,
    colors: [{ id: "p-clear", name: "Clear", hex: "#EEEEEE" }],
  },
];

/* Case 30 g + Lid 10 g in PLA+, Tray 50 g in PETG: one requirement per part, so a
   piece's grams come from the product the line names. */
const BOX = {
  id: "p-box",
  name: "Box",
  batchQuantity: 1,
  parts: [
    { id: "pt1", name: "Case", minutes: 10, materialId: "f-pla" },
    { id: "pt2", name: "Lid", minutes: 5, materialId: "f-pla" },
  ],
  materialRequirements: [
    { id: "r1", label: "Case", grams: 30, materialId: "f-pla", measurementBasis: "per_unit" },
    { id: "r2", label: "Lid", grams: 10, materialId: "f-pla", measurementBasis: "per_unit" },
  ],
};
const TRAY = {
  id: "p-tray",
  name: "Tray",
  batchQuantity: 1,
  parts: [{ id: "pt3", name: "Tray", minutes: 8, materialId: "f-petg" }],
  materialRequirements: [
    { id: "x1", label: "Tray", grams: 50, materialId: "f-petg", measurementBasis: "per_unit" },
  ],
};
const WEIGHED = [BOX, TRAY];
const weighedProduct = (id) => WEIGHED.find((p) => p.id === id) || null;

function weighedParts(line) {
  const product = weighedProduct(line && line.productId);
  if (!product) return [];
  return product.materialRequirements.map((req, i) => ({
    key: req.id,
    label: req.label,
    materialId: req.materialId,
    printPart: product.parts[i] || null,
  }));
}

function weighedLine(over) {
  return {
    id: "l1",
    qty: 1,
    productId: "p-box",
    colors: [
      { part: "r1", colorId: "c-black", name: "Black", hex: "#111111" },
      { part: "r2", colorId: "c-black", name: "Black", hex: "#111111" },
    ],
    ...over,
  };
}

function black(qty) {
  return weighedLine({ qty });
}
function oneColour(qty, colorId, name, hex) {
  return weighedLine({
    qty,
    colors: [
      { part: "r1", colorId, name, hex },
      { part: "r2", colorId, name, hex },
    ],
  });
}

function weighedBook() {
  return {
    inputs: { filaments: SPOOLS },
    quotes: [
      { id: "q-a", lines: [black(3)] },
      { id: "q-b", lines: [oneColour(1, "c-white", "White", "#FFFFFF")] },
      { id: "q-c", lines: [oneColour(1, "c-red", "Red", "#CC2222")] },
      { id: "q-d", lines: [oneColour(1, "c-blue", "Blue", "#2244CC")] },
      { id: "q-tray", lines: [{ id: "l2", qty: 2, productId: "p-tray", colors: [{ part: "x1", colorId: "p-clear", name: "Clear", hex: "#EEEEEE" }] }] },
    ],
  };
}

const weighedOptions = { findProduct: weighedProduct, lineColorParts: weighedParts };

test("the most used filament is the one with the most grams, not the most lines", () => {
  const use = filamentColors(weighedBook(), weighedOptions);
  /* PLA+ carries 240 g (120 + 40 + 40 + 40); PETG carries 100 g. */
  assert.equal(use.name, "PLA+");
  assert.equal(use.grams, 240);
  assert.equal(use.colorCount, 4);
  assert.deepEqual(
    use.colors.map((c) => c.name),
    ["Black", "Blue", "Red"],
    "three colours, heaviest first, a tie broken by name",
  );
  assert.equal(use.colors[0].grams, 120);
  assert.equal(Math.round(use.colors[0].sharePct), 50, "the share is of the filament's own grams");
  assert.equal(use.colors[0].hex, "#111111");
});

test("a practice quote is not used work, and an empty book ranks nothing", () => {
  const book = weighedBook();
  book.quotes.push({ id: "q-test", isTest: true, lines: [black(10)] });
  const use = filamentColors(book, weighedOptions);
  assert.equal(use.grams, 240, "400 g of practice work is left out");
  assert.equal(use.colors[0].grams, 120);

  const empty = filamentColors({ quotes: [], inputs: { filaments: SPOOLS } }, weighedOptions);
  assert.equal(empty, null, "nothing to rank reads as nothing, not as zero grams");
});

test("the metrics carry the filament colours, so the panel has one source", () => {
  const book = weighedBook();
  book.products = WEIGHED;
  book.quotes.forEach((q) => {
    q.statusDates = {};
    q.savedAt = "2026-12-05T10:00:00.000Z";
  });
  const metrics = overviewMetrics(book, { ...weighedOptions, todayISO: "2026-12-15" });
  assert.equal(metrics.filamentColors.name, "PLA+");
  assert.equal(metrics.filamentColors.colors.length, 3);
});
