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

test("all three panels carry raw row data within their limits", () => {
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

test("the snapshot writes nothing and pre-formats only for display", async () => {
  const src = await readFile(new URL("../lib/view-overview.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(src, /\bfetch\s*\(|requestSection|localStorage|\/api\//);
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
