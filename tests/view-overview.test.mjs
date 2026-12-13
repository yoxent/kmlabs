import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { applyStatusProgression, deriveRates } from "../lib/shop-model.mjs";
import { overviewView } from "../lib/view-overview.mjs";

const PLA = { id: "pla", name: "PLA", pricePerKg: 1000, density: 1.24 };
const rates = deriveRates({ filaments: [PLA] });

function state() {
  return {
    quotes: [
      {
        id: "q1",
        buyer: "Ada",
        number: "KM00001",
        lines: [{ id: "l1", qty: 2, unitPrice: 1000, productId: "p1", deliveryDate: "2026-12-20" }],
        orderStatus: "Pending",
        payStatus: "Pending",
        deliveryStatus: "Pending",
        deliveryDate: "2026-12-20",
        statusDates: applyStatusProgression({}, "payment", "DP paid", "2026-12-05"),
        savedAt: "2026-12-05T10:00:00.000Z",
      },
    ],
    products: [{ id: "p1", name: "Case", laborCost: 20 }],
    adWeeks: [{ id: "w1", start: "2026-12-02", end: "2026-12-08", amount: 250 }],
    invoice: [],
    inputs: { filaments: [PLA], capacityHoursPerDay: 8 },
    inventory: { warnGrams: 250, movements: [], skipped: [] },
  };
}

function view() {
  return overviewView(state(), {
    findProduct: () => null,
    rates,
    lineColorParts: () => [],
    todayISO: "2026-12-15",
  });
}

test("the cards say the month, the money, and the caveat on cost", () => {
  const snap = view();
  assert.equal(snap.monthName, "December 2026");
  const money = snap.headline.find((card) => card.key === "money");
  assert.equal(money.valueLabel, "₱2,000.00");
  assert.equal(money.subLabel, "no money in November 2026");
  const profit = snap.headline.find((card) => card.key === "profit");
  assert.match(profit.subLabel, /cost at today's rates$/);
  const open = snap.headline.find((card) => card.key === "open");
  assert.equal(open.valueLabel, "1");
  assert.match(open.subLabel, /₱2,000\.00 open/);
});

test("every card names the section that owns it", () => {
  const snap = view();
  const cards = [...snap.headline, ...snap.pulse];
  assert.equal(cards.length, 7);
  for (const card of cards) {
    assert.ok(card.section, card.key + " must name a section");
  }
  assert.equal(snap.pulse.find((card) => card.key === "stock").section, "inventory");
  assert.equal(snap.pulse.find((card) => card.key === "production").section, "production");
  assert.equal(snap.pulse.find((card) => card.key === "ads").section, "calculator");
});

test("the six-month strip marks the current month and the biggest bar", () => {
  const snap = view();
  assert.equal(snap.months.length, 6);
  assert.equal(snap.months[5].current, true);
  assert.equal(snap.months[5].barPct, 100);
  assert.equal(snap.months[0].barPct, 0);
  assert.equal(snap.months[5].valueLabel, "₱2,000.00");
  assert.equal(snap.months[5].shareLabel, "12.5%");
});

test("a month's column bands are its cost and profit shares of its money", () => {
  const snap = view();
  const december = snap.months[5];
  assert.equal(december.barPct, 100, "the only month with money is the tallest column");
  assert.equal(december.costSharePct + december.profitSharePct, 100, "the two bands fill the column");
  assert.equal(december.costSharePct, 0, "this book costs nothing, so the column is all profit");
  assert.equal(snap.months[0].barPct, 0, "a month with no money has no column");
  assert.equal(snap.months[0].costSharePct, 0);
  assert.equal(snap.months[0].profitSharePct, 0);
});

test("the activity carries the day words", () => {
  const snap = view();
  assert.equal(snap.activity.length, 1);
  assert.equal(snap.activity[0].dayLabel, "5 Dec 2026");
  assert.match(snap.activityNote, /not an edit log/);
});

test("the attention headline is the chip's count, and all three pools are named apart", () => {
  const base = state();
  /* One product with a real labour cost and one without, so the third pool is
     populated beside the two order pools. */
  base.products = [
    { id: "p1", name: "Case", laborCost: 20 },
    { id: "p2", name: "Free", laborCost: 0 },
  ];
  base.quotes = [
    /* Open, no lines: the flag the Orders chip counts. */
    { ...base.quotes[0], id: "q-issue", buyer: "Issue", deliveryDate: "", lines: [] },
    /* Delivered while the ledger is short: open work the chip does not count. */
    {
      ...base.quotes[0],
      id: "q-short",
      buyer: "Short",
      deliveryStatus: "Delivered",
      payStatus: "Pending",
      statusDates: {},
    },
  ];
  const snap = overviewView(base, {
    findProduct: () => null,
    rates,
    lineColorParts: () => [],
    todayISO: "2026-12-15",
  });
  const card = snap.headline.find((entry) => entry.key === "attention");
  assert.equal(card.value, 1, "the headline is the chip's count, not the three pools added");
  assert.equal(card.valueLabel, "1");
  assert.equal(card.deliveredShort, 1);
  assert.equal(card.products, 1);
  assert.equal(
    card.subLabel,
    "1 order missing colour or text \u00b7 1 delivered order, ledger short",
    "each order pool is a clause of its own, and none is added to the headline",
  );
  assert.equal(
    card.labourLabel,
    "1 product has no labour cost",
    "the free-labour count has its own line, apart from the headline",
  );
  assert.equal(card.tone, "mid");

  /* The other two pools alone: the headline stays the chip's zero, and the card
     still says what needs a person rather than hiding it. */
  base.quotes = [base.quotes[1]];
  const shortOnly = overviewView(base, {
    findProduct: () => null,
    rates,
    lineColorParts: () => [],
    todayISO: "2026-12-15",
  }).headline.find((entry) => entry.key === "attention");
  assert.equal(shortOnly.value, 0);
  assert.equal(
    shortOnly.subLabel,
    "0 orders missing colour or text \u00b7 1 delivered order, ledger short",
  );
  assert.equal(
    shortOnly.labourLabel,
    "1 product has no labour cost",
    "the third count is still named when no order is flagged",
  );
  assert.equal(shortOnly.tone, "mid");

  /* Zero is printed, not dropped: a quiet shop still says the count. */
  base.products = [{ id: "p1", name: "Case", laborCost: 20 }];
  const freeLabourNone = overviewView(base, {
    findProduct: () => null,
    rates,
    lineColorParts: () => [],
    todayISO: "2026-12-15",
  }).headline.find((entry) => entry.key === "attention");
  assert.equal(freeLabourNone.labourLabel, "0 products have no labour cost");
  assert.equal(freeLabourNone.value, 0, "the headline is unchanged by the third count");
});

test("all seven cards carry raw inputs beside their words", () => {
  const snap = view();
  const cards = [...snap.headline, ...snap.pulse];
  assert.equal(cards.length, 7);
  const money = snap.headline.find((card) => card.key === "money");
  assert.equal(money.value, 2000);
  assert.equal(money.monthKey, "2026-12");
  assert.equal(snap.headline.find((card) => card.key === "profit").value, 2000);
  assert.equal(snap.headline.find((card) => card.key === "open").value, 1);
  assert.equal(snap.headline.find((card) => card.key === "open").unpaid, 2000);
  assert.equal(snap.headline.find((card) => card.key === "attention").value, 0);
  const production = snap.pulse.find((card) => card.key === "production");
  assert.equal(typeof production.waiting, "number");
  assert.equal(typeof production.loadOk, "boolean");
  const stock = snap.pulse.find((card) => card.key === "stock");
  assert.equal(stock.tracked, 0);
  const ads = snap.pulse.find((card) => card.key === "ads");
  assert.equal(ads.value, 250);
  assert.equal(ads.monthKey, "2026-12");
  assert.equal(typeof ads.sharePct, "number");

  /* The same numbers ride at the top, so a caller never parses a label. */
  assert.equal(snap.monthKey, "2026-12");
  assert.equal(snap.lastMonthKey, "2026-11");
  assert.equal(snap.openOrders.count, 1);
  assert.equal(snap.attention.products, 0);
  assert.equal(snap.stock.tracked, 0);
  assert.equal(snap.ads.sales, 2000);
});

test("all four panels carry raw row data within their limits", () => {
  const snap = view();
  assert.equal(snap.months.length, 6);
  assert.equal(snap.months[5].key, "2026-12");
  assert.equal(snap.months[5].value, 2000);
  assert.equal(snap.months[5].cost, 0);
  assert.equal(snap.months[5].ads, 250);
  assert.equal(typeof snap.months[5].sharePct, "number");

  assert.ok(snap.topProducts.length <= 5);
  assert.equal(snap.topProducts[0].pieces, 2);
  assert.equal(snap.topProducts[0].revenue, 2000);
  assert.equal(typeof snap.topProducts[0].sharePct, "number");

  assert.ok(snap.activity.length <= 8);
  assert.equal(typeof snap.activity[0].amount, "number");
  assert.match(snap.activity[0].day, /^\d{4}-\d{2}-\d{2}$/);
});

test("the recent orders print the number, buyer, total, status and day", () => {
  const base = state();
  base.quotes = Array.from({ length: 7 }, (_, i) => ({
    ...base.quotes[0],
    id: "q-recent-" + i,
    number: "KM0001" + i,
    buyer: "Buyer " + i,
    savedAt: "2026-12-" + String(10 + i).padStart(2, "0") + "T09:00:00.000Z",
  }));
  const snap = overviewView(base, {
    findProduct: () => null,
    rates,
    lineColorParts: () => [],
    todayISO: "2026-12-15",
  });

  assert.equal(snap.recentOrders.length, 6, "the panel's own limit");
  const first = snap.recentOrders[0];
  assert.equal(first.id, "q-recent-6");
  assert.equal(first.numberLabel, "KM00016");
  assert.equal(first.buyer, "Buyer 6");
  assert.equal(first.statusLabel, "Pending");
  assert.equal(first.totalLabel, "\u20b12,000.00");
  assert.equal(first.dayLabel, "16 Dec 2026");
  assert.equal(first.section, "orders");
  assert.equal(snap.recentOrders[5].id, "q-recent-1", "the oldest of the six, not the seventh");
});

test("a recent order's total prints as money, even when the record's total carries cents", () => {
  /* A costed line multiplies a rate by a quantity, so a grand total can carry more
     decimals than a peso prints: 240.00132026 is a real record's total. The cell is
     money. A raw label is what let the browser spec read 240.00132026 out of a cell
     it expected to hold 240.00, because `pesos()` strips every digit in the cell. */
  const base = state();
  base.quotes[0].lines = [
    { id: "l1", qty: 1, unitPrice: 240.00132026, productId: "p1" },
  ];
  const snap = overviewView(base, {
    findProduct: () => null,
    rates,
    lineColorParts: () => [],
    todayISO: "2026-12-15",
  });
  assert.equal(snap.recentOrders[0].totalLabel, "\u20b1240.00", "the total is money");
  assert.match(snap.recentOrders[0].totalLabel, /^\u20b1[\d,]+\.\d{2}$/);
});

test("the panel paints the recent orders and a press opens Orders", async () => {
  const src = await readFile(
    new URL("../components/shop/overview-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(src, /data-overview-recent-orders/, "the list has its own hook");
  assert.match(src, /data-overview-recent-order=\{row\.numberLabel\}/, "a row is named by its number");
  assert.match(src, /data-overview-recent-total/, "the total has its own cell");
  assert.match(src, /snap\.recentOrders\.map/, "one row per order the getter hands over");
  assert.match(src, /requestSection\(row\.section\)/, "a press opens the section that owns the order");
  assert.match(src, /No saved orders yet/, "an empty book says so instead of painting nothing");
});

test("the snapshot writes nothing and pre-formats only for display", async () => {
  const src = await readFile(new URL("../lib/view-overview.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(src, /\bfetch\s*\(|requestSection|localStorage|\/api\//);
});

/* The chart is a panel component: the module stays numbers and words, and the
   chart draws the very rows the table prints. Two bands in one column is what
   makes a column's height the month's money in. No chart library: the approved
   plan asked for plain CSS bars, and the shop uses none elsewhere. */
test("the six-month chart is plain CSS bars that stack cost under profit", async () => {
  const chart = await readFile(
    new URL("../components/shop/overview-months-chart.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(chart, /recharts/, "no chart library");
  assert.doesNotMatch(chart, /components\/ui\/chart/, "no vendored chart wrapper");
  assert.match(chart, /data-overview-bar-cost/, "the cost band has its own hook");
  assert.match(chart, /data-overview-bar-profit/, "the profit band has its own hook");
  assert.ok(
    chart.indexOf("data-overview-bar-profit") < chart.indexOf("data-overview-bar-cost"),
    "the profit is drawn above the cost, so the cost sits on the axis",
  );
  /* Every height is the snapshot's own percentage: the chart computes no figure. */
  assert.match(chart, /row\.barPct/, "the column's height is the month's share of the tallest");
  assert.match(chart, /row\.costSharePct/);
  assert.match(chart, /row\.profitSharePct/);
  /* The words come from the table's own money strings. A second money format here
     would let the two disagree after a rounding change. */
  assert.match(chart, /row\.costLabel/);
  assert.match(chart, /row\.profitLabel/);
  assert.doesNotMatch(chart, /\bmoney\s*\(|\bnf\s*\(/);
});

/* ---- the filament the book uses most ---- */

/* One spool with two colours and one product of two parts: Case 30 g + Lid 10 g.
   Two orders in black (qty 2) and one in white (qty 1) give 80 g and 40 g. */
const SPOOL = {
  id: "f-pla",
  name: "PLA+",
  pricePerKg: 1000,
  density: 1.24,
  netGrams: 1000,
  colors: [
    { id: "c-black", name: "Black", hex: "#111111" },
    { id: "c-white", name: "White", hex: "#FFFFFF" },
  ],
};
const FILAMENT_BOX = {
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
const filamentProduct = (id) => (id === FILAMENT_BOX.id ? FILAMENT_BOX : null);
const filamentParts = () =>
  FILAMENT_BOX.materialRequirements.map((req, i) => ({
    key: req.id,
    label: req.label,
    materialId: req.materialId,
    printPart: FILAMENT_BOX.parts[i] || null,
  }));

function filamentLine(qty, colorId, name, hex) {
  return {
    id: "l1",
    qty,
    productId: FILAMENT_BOX.id,
    colors: [
      { part: "r1", colorId, name, hex },
      { part: "r2", colorId, name, hex },
    ],
  };
}

function filamentQuote(id, line) {
  return {
    id,
    buyer: "Ada",
    number: id === "q-1" ? "KM00001" : "KM00002",
    lines: [line],
    orderStatus: "Pending",
    payStatus: "Pending",
    deliveryStatus: "Pending",
    statusDates: {},
    savedAt: "2026-12-05T10:00:00.000Z",
  };
}

function filamentState() {
  return {
    quotes: [
      filamentQuote("q-1", filamentLine(2, "c-black", "Black", "#111111")),
      filamentQuote("q-2", filamentLine(1, "c-white", "White", "#FFFFFF")),
    ],
    products: [FILAMENT_BOX],
    inputs: { filaments: [SPOOL], capacityHoursPerDay: 8 },
    inventory: { warnGrams: 250, movements: [], skipped: [] },
  };
}

test("the snapshot formats the filament's three heaviest colours", () => {
  const snap = overviewView(filamentState(), {
    findProduct: filamentProduct,
    rates: deriveRates({ filaments: [SPOOL] }),
    lineColorParts: filamentParts,
    todayISO: "2026-12-15",
  });

  const card = snap.filamentColors;
  assert.ok(card, "the card has a filament to name");
  assert.equal(card.name, "PLA+");
  assert.equal(card.grams, 120);
  assert.equal(card.gramsLabel, "120 g");
  assert.equal(card.colorLabel, "2 colours");
  assert.deepEqual(card.colors.map((row) => row.name), ["Black", "White"]);
  assert.equal(card.colors[0].hex, "#111111", "the swatch keeps the library's hex");
  assert.equal(card.colors[0].gramsLabel, "80 g");
  assert.equal(card.colors[0].shareLabel, "66.7%", "the share is of this filament's grams");

  /* Nothing weighable reads as nothing, not as zero grams. */
  const empty = overviewView(state(), {
    findProduct: () => null,
    rates,
    lineColorParts: () => [],
    todayISO: "2026-12-15",
  });
  assert.equal(empty.filamentColors, null);
});

test("the panel paints the filament colours it is handed", async () => {
  const src = await readFile(
    new URL("../components/shop/overview-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(src, /data-overview-filament-colors/, "the card has its own hook");
  assert.match(src, /data-overview-filament-color=\{row\.colorId\}/, "a colour is named by its id");
  assert.match(src, /snap\.filamentColors\.colors\.map/, "one row per colour the snapshot ranks");
  assert.match(src, /backgroundColor: row\.hex/, "the swatch paints the library's hex");
  assert.match(src, /No order carries grams yet/, "an empty book says so instead of ranking nothing");
});

test("the panel draws the chart and one share bar per ranking", async () => {
  const src = await readFile(
    new URL("../components/shop/overview-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(src, /<OverviewMonthsChart rows=\{snap\.months\} \/>/, "the chart reads the snapshot's rows");
  /* Both rankings draw their bar with the same component and hand it the figure
     the row prints, so a fixed width cannot creep back into one of them. */
  assert.equal(
    (src.match(/<ShareBar /g) || []).length,
    3,
    "one bar component for a month, a top product and a filament colour",
  );
  assert.equal(
    (src.match(/<ShareBar pct=\{row\.sharePct\}/g) || []).length,
    2,
    "each bar is given the row's own percentage",
  );
});

test("view-overview exports only overviewView and touches no DOM", async () => {
  const src = await readFile(new URL("../lib/view-overview.mjs", import.meta.url), "utf8");
  const exports = [...src.matchAll(/^export (?:async )?(?:function|const|let|var|class) ([A-Za-z0-9_$]+)/gm)].map(
    (m) => m[1],
  );
  assert.deepEqual(exports, ["overviewView"]);
  assert.doesNotMatch(src, /\bdocument\b/);
  assert.doesNotMatch(src, /\bwindow\b/);
  assert.doesNotMatch(src, /\binnerHTML\b/);
  assert.doesNotMatch(src, /\blocalStorage\b/);
});
