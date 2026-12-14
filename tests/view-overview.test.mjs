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

test("the six-month strip runs oldest to newest and marks the biggest bar", () => {
  const snap = view();
  assert.equal(snap.months.length, 6);
  /* Left to right is time order, so the month the shop is in is the last column,
     beside the axis end, and the oldest month opens the run. */
  assert.equal(snap.months[5].current, true, "the current month closes the strip");
  /* ₱2,000 against the fixed ₱100,000 ceiling is 2% of the track (owner, 2026-12-14). */
  assert.equal(snap.months[5].barPct, 2, "December's money is drawn against the ₱100k axis");
  assert.equal(snap.months[0].barPct, 0, "the oldest month holds nothing");
  assert.equal(snap.months[5].valueLabel, "₱2,000.00");
  assert.equal(snap.months[5].shareLabel, "12.5%");
  assert.equal(snap.months[0].shortLabel, "Jul");
  assert.equal(snap.months[5].shortLabel, "Dec");
});

test("a month's column bands are its cost and profit shares of its money", () => {
  const snap = view();
  const december = snap.months[5];
  assert.equal(december.barPct, 2, "December's money is drawn against the ₱100k axis");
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
  /* Read from the current month by key: the strip runs oldest first, so index 0 is
     the oldest month and the current one is last. */
  const december = snap.months.find((row) => row.key === "2026-12");
  assert.ok(december, "the strip carries the current month");
  assert.equal(december.value, 2000);
  assert.equal(december.cost, 0);
  assert.equal(december.ads, 250);
  assert.equal(typeof snap.months[0].sharePct, "number");

  assert.ok(snap.productsByMonth.length === 6, "one row set per month of the strip");
  /* By key, for the same reason as the months above. */
  const decemberProducts = snap.productsByMonth.find((month) => month.key === "2026-12");
  assert.ok(decemberProducts, "the ranking carries the current month");
  assert.equal(decemberProducts.shortLabel, "Dec", "the chip's own shortening");
  assert.equal(decemberProducts.moneyLabel, "\u20b12,000.00");
  assert.ok(decemberProducts.rows.length <= 5);
  assert.equal(decemberProducts.rows[0].piecesLabel, "2 pcs");
  assert.equal(typeof decemberProducts.rows[0].sharePct, "number");
  /* The card prints no money on a ranking row: the share is the figure it shows,
     and the raw revenue rides along for a caller that needs the number. */
  assert.equal(decemberProducts.rows[0].revenueLabel, undefined);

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
  /* Column height is the snapshot's barPct (money against the ₱100k axis). */
  assert.match(chart, /row\.barPct/, "the column's height is money against the axis ceiling");
  assert.match(chart, /row\.costSharePct/);
  assert.match(chart, /row\.profitSharePct/);
  /* Floor ₱0, ceiling ₱100,000 until a month earns more (owner, 2026-12-14). */
  assert.match(chart, /OVERVIEW_REVENUE_AXIS_CEILING = 100000/, "the axis ceiling is fixed at ₱100k");
  assert.match(chart, /Math\.max\(OVERVIEW_REVENUE_AXIS_CEILING, peak\)/, "a taller month raises the ceiling");
  assert.doesNotMatch(chart, /niceStep/, "the old auto-scaled step is gone");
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

test("the snapshot formats the filament's colours, the legend and the pie", () => {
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
  assert.deepEqual(card.legend.map((row) => row.name), ["Black", "White"]);
  assert.equal(card.legend[0].hex, "#111111", "the swatch keeps the library's hex");
  assert.equal(card.legend[0].gramsLabel, "80 g");
  assert.equal(card.legend[0].shareLabel, "66.7%", "the share is of this filament's grams");
  /* Two colours, both named: nothing is folded away. */
  assert.equal(card.legend.some((row) => row.folded), false);

  /* The pie is one gradient built from those same shares, in those same hexes,
     opening at 12 o'clock and closing at 100% so the circle has no gap. */
  assert.match(card.pieGradient, /^conic-gradient\(/);
  assert.match(card.pieGradient, /#111111 0\.00% 66\.67%/, "the first wedge starts at the top");
  assert.match(card.pieGradient, /#FFFFFF 66\.67% 100\.00%/, "the last wedge closes the circle");
  assert.match(card.pieLabel, /^2 colours of PLA\+ across 120 g$/);

  /* Nothing weighable reads as nothing, not as zero grams. */
  const empty = overviewView(state(), {
    findProduct: () => null,
    rates,
    lineColorParts: () => [],
    todayISO: "2026-12-15",
  });
  assert.equal(empty.filamentColors, null);
});

test("a pie of equal thirds still closes at 100%", () => {
  /* Three colours at 100/3 each: their printed shares are 33.33, and three of
     those add up to 99.99 — a hundredth of a degree short, which a browser paints
     as a pale sliver of whatever sits behind the circle. The last stop is forced
     to 100%, so this is the case that proves it: remove the forcing and the
     gradient ends at 99.99 instead. */
  const colours = ["A", "B", "C"].map((name, i) => ({ id: "c-" + i, name, hex: "#00000" + i }));
  const spool = { ...SPOOL, colors: colours };
  const requirements = [
    { id: "r1", label: "Body", grams: 10, materialId: spool.id, measurementBasis: "per_unit" },
  ];
  const product = { ...FILAMENT_BOX, materialRequirements: requirements, parts: [] };
  const quotes = colours.map((colour, i) => ({
    id: "q-" + i,
    buyer: "Ada",
    number: "KM0000" + i,
    lines: [
      {
        id: "l1",
        qty: 1,
        productId: product.id,
        colors: [{ part: "r1", colorId: colour.id, name: colour.name, hex: colour.hex }],
      },
    ],
    statusDates: {},
    savedAt: "2026-12-05T10:00:00.000Z",
  }));
  const snap = overviewView(
    { quotes, products: [product], inputs: { filaments: [spool] }, inventory: {} },
    {
      findProduct: (id) => (id === product.id ? product : null),
      rates: deriveRates({ filaments: [spool] }),
      lineColorParts: () => requirements.map((req) => ({ key: req.id, label: req.label, materialId: req.materialId })),
      todayISO: "2026-12-15",
    },
  );
  const gradient = snap.filamentColors.pieGradient;
  assert.match(gradient, /#000000 0\.00% 33\.33%/, "the first third");
  assert.match(gradient, /#000001 33\.33% 66\.67%/, "the second third");
  assert.match(
    gradient,
    /#000002 66\.67% 100\.00%\)$/,
    "the last third is stretched to 100%, so the circle has no sliver of a gap",
  );
});

test("every colour is listed, and nothing is folded away", () => {
  /* Seven colours: the legend carries all seven (the card fills under the pie
     and scrolls if they do not fit). An earlier version named five and folded
     the rest into "2 other colours", which hid the very thing the card is for
     (owner, 2026-12-14). */
  const colours = Array.from({ length: 7 }, (_, i) => ({
    id: "c-" + i,
    name: "Colour " + i,
    hex: "#00000" + i,
  }));
  const spool = { ...SPOOL, colors: colours };
  const requirements = [{ id: "r1", label: "Body", grams: 10, materialId: spool.id, measurementBasis: "per_unit" }];
  const product = { ...FILAMENT_BOX, materialRequirements: requirements, parts: [] };
  const quotes = colours.map((colour, i) => ({
    id: "q-" + i,
    buyer: "Ada",
    number: "KM0000" + i,
    lines: [
      {
        id: "l1",
        qty: 7 - i,
        productId: product.id,
        colors: [{ part: "r1", colorId: colour.id, name: colour.name, hex: colour.hex }],
      },
    ],
    statusDates: {},
    savedAt: "2026-12-05T10:00:00.000Z",
  }));
  const snap = overviewView(
    { quotes, products: [product], inputs: { filaments: [spool] }, inventory: {} },
    {
      findProduct: (id) => (id === product.id ? product : null),
      rates: deriveRates({ filaments: [spool] }),
      lineColorParts: () => requirements.map((req) => ({ key: req.id, label: req.label, materialId: req.materialId })),
      todayISO: "2026-12-15",
    },
  );

  const card = snap.filamentColors;
  assert.equal(card.colorCount, 7);
  assert.equal(card.legend.length, 7, "all seven colours, not five plus a folded row");
  assert.equal(
    card.legend.filter((row) => row.folded).length,
    0,
    "nothing is folded away any more",
  );
  assert.equal(
    card.legend.reduce((sum, row) => sum + row.grams, 0),
    card.grams,
    "the legend weighs the whole spool",
  );
  /* Every colour owns a wedge: seven wedges, two stops each. */
  assert.equal(
    (card.pieGradient.match(/%/g) || []).length,
    14,
    "seven wedges, each with two stops",
  );
});

test("the panel paints the filament colours as a pie with a legend", async () => {
  const src = await readFile(
    new URL("../components/shop/overview-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(src, /data-overview-filament-colors/, "the card has its own hook");
  assert.match(src, /data-overview-pie\b/, "the pie has its own hook");
  assert.match(src, /data-overview-pie-legend/, "the legend has its own hook");
  assert.match(src, /data-overview-filament-color=\{row\.colorId/, "a colour row is named by its id");
  assert.match(src, /colours\.legend\.map/, "one legend row per row the snapshot ranks");
  assert.match(src, /backgroundImage: colours\.pieGradient/, "the pie paints the snapshot's gradient");
  assert.match(src, /aria-label=\{colours\.pieLabel\}/, "the circle says what it shows");
  assert.match(src, /backgroundColor: row\.hex/, "the swatch paints the library's hex");
  assert.match(src, /No order carries grams yet/, "an empty book says so instead of ranking nothing");
  /* Months owns the row height; on xl colours fills that cell absolutely and the
     legend scrolls inside, so a long spool cannot grow the months card
     (owner, 2026-12-14). */
  assert.match(src, /data-overview-colours-slot/, "colours sits in a slot the months card sizes");
  assert.match(src, /xl:absolute xl:inset-0/, "colours fills the months-sized cell on xl");
  assert.match(src, /flex-1[^"]*overflow-y-auto/, "the legend fills then scrolls under the pie");
  assert.match(src, /scrollbar-gutter:stable/, "the scrollbar does not sit on the figures");
  assert.doesNotMatch(src, /max-h-\[8\.75rem\]/, "the five-row cap is gone");
  /* The pie is one gradient the snapshot built, not a second chart library, not a
     canvas, and not shares recomputed here: the approved plan's plain-CSS rule
     covers this card too. */
  assert.doesNotMatch(src, /recharts|<canvas/i);
  assert.doesNotMatch(src, /conic-gradient\(\$\{|conic-gradient\(`/, "the panel never builds the gradient itself");
});

test("the panel draws the chart and one share bar per row that has one", async () => {
  const src = await readFile(
    new URL("../components/shop/overview-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(src, /<OverviewMonthsChart rows=\{snap\.months\} \/>/, "the chart reads the snapshot's rows");
  /* The month table and the ranking draw their bar with the same component and
     hand it the row's own figure, so a fixed width cannot creep back into one of
     them. The colours card uses the pie instead of per-colour bars. */
  assert.equal(
    (src.match(/<ShareBar /g) || []).length,
    2,
    "one bar component for a month row and a product row",
  );
  assert.equal(
    (src.match(/<ShareBar pct=\{row\.sharePct\}/g) || []).length,
    1,
    "the ranking bar is given the row's own percentage",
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
