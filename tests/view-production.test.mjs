import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createUi } from "../lib/presentation-state.mjs";
import { productionView, stockPiecesForLine } from "../lib/view-production.mjs";

test("view-production formats through display-format, not a local copy", async () => {
  const src = await readFile(new URL("../lib/view-production.mjs", import.meta.url), "utf8");
  assert.match(src, /from "\.\/display-format\.mjs"/);
  assert.doesNotMatch(src, /function hoursShort\(/);
});

test("view-production takes its status tone from status-tone", async () => {
  const src = await readFile(new URL("../lib/view-production.mjs", import.meta.url), "utf8");
  assert.match(src, /from "\.\/status-tone\.mjs"/);
  assert.doesNotMatch(src, /function statusTone\(/);
});

test("the board carries on-hand weight per spool colour", () => {
  const state = {
    quotes: [],
    inputs: {},
    inventory: {
      warnGrams: 250,
      movements: [
        { id: "mv-1", kind: "receive", materialId: "fA", colorId: "c1", materialName: "PLA+", colorName: "Black", hex: "#111111", deltaGrams: 1000, role: "kmlabs", at: "2025-12-01T00:00:00.000Z" },
        { id: "mv-2", kind: "consume", quoteId: "q1", printKey: "k1", materialId: "fA", colorId: "c1", materialName: "PLA+", colorName: "Black", hex: "#111111", deltaGrams: -250, role: "kmlabs", at: "2025-12-01T00:00:00.000Z" },
      ],
      skipped: [],
    },
  };
  const view = productionView(state, createUi(), baseOpts());
  assert.deepEqual(view.stock.onHand, { ["fA\u001f#111111"]: 750 });
});

/* The panel's figure is the same shelf the snapshot carries, asked with its own
   material and hex. Untracked is null rather than 0: a colour nobody has received is
   a skip, and a tracked-but-empty shelf is the one that reads as 0 g. */
test("a colour panel carries its own on-hand grams, and none for an untracked colour", () => {
  const product = colorProduct("p-color");
  const q = openQuote("q-onhand", { lines: [colorLine("l1", "p-color")] });
  const state = filamentsState([q]);
  state.inventory = {
    warnGrams: 250,
    movements: [
      { id: "mv-1", kind: "receive", materialId: "fil1", colorId: "c1", materialName: "Matte PLA", colorName: "Forest Green", hex: "#228b22", deltaGrams: 1000, role: "kmlabs", at: "2025-12-01T00:00:00.000Z" },
      { id: "mv-2", kind: "consume", quoteId: "q-onhand", printKey: "k1", materialId: "fil1", colorId: "c1", materialName: "Matte PLA", colorName: "Forest Green", hex: "#228b22", deltaGrams: -250, role: "kmlabs", at: "2025-12-01T00:00:00.000Z" },
    ],
    skipped: [],
  };
  const opts = baseOpts({ findProduct: (id) => (id === "p-color" ? product : null) });
  const colorUi = () => Object.assign(createUi(), { prodView: "all", prodGroup: "color" });

  const tracked = findNodes(productionView(state, colorUi(), opts).board.open, "color-panel");
  assert.equal(tracked.length, 1, "expected one colour panel");
  assert.equal(tracked[0].onHandGrams, 750);
  assert.equal(tracked[0].gramLabel, "750 g", "the grams print beside the colour name");
  assert.equal(tracked[0].lowStock, null, "750 g is above the 250 g limit: no pill");

  const bare = findNodes(productionView(filamentsState([q]), colorUi(), opts).board.open, "color-panel");
  assert.equal(bare[0].onHandGrams, null, "an untracked colour has no figure, not 0 g");
  assert.equal(bare[0].gramLabel, "", "and no grams to print");
  assert.equal(bare[0].lowStock, null, "nor a Low pill: a skip is not an empty shelf");
});

/* The chip is Inventory's rule at Inventory's boundary: the limit itself is Low, one
   gram over is not, and an empty shelf is Out. The pill is the only part that
   disappears when the shelf is comfortable — the grams stay. */
test("the colour panel's pill turns Low at the limit and Out at zero", () => {
  const product = colorProduct("p-color");
  const opts = baseOpts({ findProduct: (id) => (id === "p-color" ? product : null) });
  const colorUi = () => Object.assign(createUi(), { prodView: "all", prodGroup: "color" });
  function shelf(afterGrams) {
    const q = openQuote("q-low", { lines: [colorLine("l1", "p-color")] });
    const state = filamentsState([q]);
    state.inventory = {
      warnGrams: 250,
      movements: [
        { id: "mv-1", kind: "receive", materialId: "fil1", colorId: "c1", materialName: "Matte PLA", colorName: "Forest Green", hex: "#228b22", deltaGrams: afterGrams, role: "kmlabs", at: "2025-12-01T00:00:00.000Z" },
      ],
      skipped: [],
    };
    return findNodes(productionView(state, colorUi(), opts).board.open, "color-panel")[0];
  }

  assert.deepEqual(shelf(250).lowStock, { label: "Low", tone: "mid" }, "the limit is inclusive");
  assert.equal(shelf(251).lowStock, null, "one gram over the limit is comfortable");
  assert.deepEqual(shelf(0).lowStock, { label: "Out", tone: "off" });
  assert.equal(shelf(0).gramLabel, "0 g", "a tracked empty shelf is a real zero");
});

function baseOpts(overrides) {
  return {
    findProduct: () => null,
    todayISO: "2025-12-01",
    focusQuoteId: null,
    ...overrides,
  };
}

function openQuote(id, extras) {
  return {
    id,
    buyer: "Buyer",
    number: "KM00001",
    date: "2025-11-20",
    deliveryDate: "2025-12-20",
    lines: [{ qty: 1, unitPrice: 100, productId: "", production: "PLA 60min" }],
    orderStatus: "Pending",
    payStatus: "Pending",
    deliveryStatus: "Pending",
    productionStatus: "Pending",
    ...extras,
  };
}

function scheduledQuote(id, date, minutes) {
  return openQuote(id, {
    production: [{ id: "e1", date: date || "2025-12-02", minutes: minutes == null ? 60 : minutes }],
  });
}

/* Every export is auto-imported into the blob by exact name, so each one is a
   possible collision. `lineColorPieces` / `piecePrintKey` stay private (the blob
   has its own); `stockPiecesForLine` is the one deliberate extra, the builder
   Inventory deducts from (tests/inventory-builder-parity.test.mjs). */
test("view-production exports productionView, productionMetrics and stockPiecesForLine", async () => {
  const src = await readFile(new URL("../lib/view-production.mjs", import.meta.url), "utf8");
  const exports = [...src.matchAll(/^export (?:async )?(?:function|const|let|var|class) ([A-Za-z0-9_$]+)/gm)].map(
    (m) => m[1],
  );
  /* `productionMetrics` is the Overview's getter: the board and the card read one
     figure. `stockPiecesForLine` is the builder Inventory deducts from. */
  assert.deepEqual(exports.slice().sort(), ["productionMetrics", "productionView", "stockPiecesForLine"]);
});

test("module source has no DOM APIs", async () => {
  const src = await readFile(new URL("../lib/view-production.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(src, /\bdocument\b/);
  assert.doesNotMatch(src, /\binnerHTML\b/);
  assert.doesNotMatch(src, /\bgetElementById\b/);
});

test("no quotes → empty.kind none, zero metrics, board null or empty", () => {
  const ui = createUi();
  const snap = productionView(
    { quotes: [], inputs: { capacityHoursPerDay: 8, productionSoonDays: 1 } },
    ui,
    baseOpts(),
  );
  assert.equal(snap.empty?.kind, "none");
  assert.equal(snap.metrics.waiting, 0);
  assert.equal(snap.metrics.scheduled, 0);
  const boardEmpty =
    snap.board == null
    || (Array.isArray(snap.board.open) && snap.board.open.length === 0
      && Array.isArray(snap.board.done) && snap.board.done.length === 0);
  assert.equal(boardEmpty, true);
});

test("one unscheduled open quote → waiting 1, empty null on waiting/all", () => {
  const q = openQuote("q1");
  const state = { quotes: [q], inputs: { capacityHoursPerDay: 8, productionSoonDays: 1 } };

  const waiting = productionView(state, Object.assign(createUi(), { prodView: "waiting" }), baseOpts());
  assert.equal(waiting.metrics.waiting, 1);
  assert.equal(waiting.metrics.scheduled, 0);
  assert.equal(waiting.empty, null);

  const all = productionView(state, Object.assign(createUi(), { prodView: "all" }), baseOpts());
  assert.equal(all.metrics.waiting, 1);
  assert.equal(all.empty, null);
});

test("scheduled view with only waiting work → empty.kind no-match", () => {
  const ui = createUi();
  ui.prodView = "scheduled";
  const snap = productionView(
    { quotes: [openQuote("q-wait")], inputs: { capacityHoursPerDay: 8, productionSoonDays: 1 } },
    ui,
    baseOpts(),
  );
  assert.equal(snap.metrics.waiting, 1);
  assert.equal(snap.metrics.scheduled, 0);
  assert.equal(snap.empty?.kind, "no-match");
});

test("waiting view with only scheduled open work → empty.kind all-scheduled", () => {
  const ui = createUi();
  ui.prodView = "waiting";
  const snap = productionView(
    {
      quotes: [scheduledQuote("q-sched", "2025-12-02", 120)],
      inputs: { capacityHoursPerDay: 8, productionSoonDays: 1 },
    },
    ui,
    baseOpts(),
  );
  assert.equal(snap.metrics.waiting, 0);
  assert.equal(snap.metrics.scheduled, 1);
  assert.equal(snap.empty?.kind, "all-scheduled");
});

test("toolbar mirrors ui fields and productionSoonDays", () => {
  const ui = createUi();
  ui.prodGroup = "material";
  ui.prodView = "all";
  ui.prodShowCompleted = false;
  ui.prodSearch = "case";
  ui.prodSort = "need-desc";
  const snap = productionView(
    { quotes: [], inputs: { capacityHoursPerDay: 8, productionSoonDays: 3 } },
    ui,
    baseOpts(),
  );
  assert.equal(snap.toolbar.group, "material");
  assert.equal(snap.toolbar.view, "all");
  assert.equal(snap.toolbar.showCompleted, false);
  assert.equal(snap.toolbar.search, "case");
  assert.equal(snap.toolbar.soonDays, 3);
  assert.equal(snap.toolbar.sortKey, "need");
  assert.equal(snap.toolbar.sortDir, "desc");
});

test("load metric uses hoursShort over next 7 days vs capacity", () => {
  const ui = createUi();
  /* 180 minutes booked on day 1 of the window → 3h; capacity 10h/day × 7 = 70h */
  const snap = productionView(
    {
      quotes: [scheduledQuote("q-load", "2025-12-01", 180)],
      inputs: { capacityHoursPerDay: 10, productionSoonDays: 1 },
    },
    ui,
    baseOpts({ todayISO: "2025-12-01" }),
  );
  assert.equal(snap.metrics.loadLabel, "3h of 70h");
  assert.equal(snap.metrics.loadOk, true);

  const overload = productionView(
    {
      quotes: [scheduledQuote("q-over", "2025-12-01", 10 * 60 * 7 + 60)],
      inputs: { capacityHoursPerDay: 10, productionSoonDays: 1 },
    },
    ui,
    baseOpts({ todayISO: "2025-12-01" }),
  );
  assert.equal(overload.metrics.loadOk, false);
  assert.equal(overload.metrics.loadLabel, "71h of 70h");
});

test("focusQuoteId comes from opts", () => {
  const snap = productionView(
    { quotes: [], inputs: { capacityHoursPerDay: 8, productionSoonDays: 1 } },
    createUi(),
    baseOpts({ focusQuoteId: "q-focus" }),
  );
  assert.equal(snap.focusQuoteId, "q-focus");
});

test("search miss → empty no-match; printTexts hit keeps empty null; line.production alone does not hit", () => {
  const q = openQuote("q-search", {
    buyer: "Ada Buyer",
    number: "KM00042",
    lines: [{
      id: "l1",
      name: "Case",
      qty: 1,
      unitPrice: 100,
      productId: "",
      production: "PLA 100g · 60min",
      printTexts: [{ part: "Text", text: "Happy Birthday" }],
    }],
  });
  const state = { quotes: [q], inputs: { capacityHoursPerDay: 8, productionSoonDays: 1 } };

  const miss = productionView(
    state,
    Object.assign(createUi(), { prodView: "all", prodSearch: "nope-xyz" }),
    baseOpts(),
  );
  assert.equal(miss.empty?.kind, "no-match");
  assert.equal(miss.metrics.waiting, 1);

  const byPrint = productionView(
    state,
    Object.assign(createUi(), { prodView: "all", prodSearch: "birthday" }),
    baseOpts(),
  );
  assert.equal(byPrint.empty, null);

  const byMfgOnly = productionView(
    state,
    Object.assign(createUi(), { prodView: "all", prodSearch: "100g" }),
    baseOpts(),
  );
  assert.equal(byMfgOnly.empty?.kind, "no-match");

  const byBuyer = productionView(
    state,
    Object.assign(createUi(), { prodView: "waiting", prodSearch: "ada" }),
    baseOpts(),
  );
  assert.equal(byBuyer.empty, null);
});

test("junk prodView normalizes once for toolbar, filter, and empty", () => {
  const snap = productionView(
    {
      quotes: [scheduledQuote("q-sched", "2025-12-02", 60)],
      inputs: { capacityHoursPerDay: 8, productionSoonDays: 1 },
    },
    Object.assign(createUi(), { prodView: "junk" }),
    baseOpts(),
  );
  assert.equal(snap.toolbar.view, "all", "an unknown view reads as All");
  assert.notEqual(snap.empty?.kind, "all-scheduled", "All shows the scheduled quote");
});

test("material share name and color piece search hit; remaining-minutes helpers wired", async () => {
  const src = await readFile(new URL("../lib/view-production.mjs", import.meta.url), "utf8");
  assert.match(src, /function lineRemainingMinutes\b/);
  assert.match(src, /lineRemainingMinutes\(q, line, part\.minutes/);
  assert.match(src, /function linePrintShown\b/);
  assert.doesNotMatch(src, /line && line\.production \|\| ""/);

  const q = openQuote("q-mat", {
    buyer: "Mat Buyer",
    lines: [{
      id: "l1",
      name: "Case",
      qty: 1,
      unitPrice: 100,
      productId: "p1",
      production: "PLA 60min",
      printText: "",
      colors: [{ part: "case", name: "Forest Green", hex: "#228B22" }],
    }],
  });
  const product = {
    id: "p1",
    name: "Case",
    parts: [{ id: "part1", name: "Shell", materialId: "fil1", minutes: 60 }],
    materialRequirements: [{ id: "case", label: "Shell", materialId: "fil1" }],
  };
  const state = {
    quotes: [q],
    inputs: {
      capacityHoursPerDay: 8,
      productionSoonDays: 1,
      filaments: [{ id: "fil1", name: "Matte PLA", netGrams: 1000, spoolPrice: 500, colors: [] }],
    },
  };
  const opts = baseOpts({
    findProduct: (id) => (id === "p1" ? product : null),
  });

  const byFilament = productionView(
    state,
    Object.assign(createUi(), { prodView: "all", prodSearch: "matte" }),
    opts,
  );
  assert.equal(byFilament.empty, null);

  const byColor = productionView(
    state,
    Object.assign(createUi(), { prodView: "all", prodSearch: "forest" }),
    opts,
  );
  assert.equal(byColor.empty, null);

  const byPart = productionView(
    state,
    Object.assign(createUi(), { prodView: "all", prodSearch: "shell" }),
    opts,
  );
  assert.equal(byPart.empty, null);
});

function colorProduct(id) {
  return {
    id,
    name: "Case",
    parts: [{ id: "part1", name: "Shell", materialId: "fil1", minutes: 60 }],
    materialRequirements: [{ id: "case", label: "Shell", materialId: "fil1" }],
  };
}

function colorLine(lineId, productId) {
  return {
    id: lineId,
    name: "Case",
    qty: 1,
    unitPrice: 100,
    productId,
    production: "PLA 60min",
    printText: "",
    colors: [{ part: "case", name: "Forest Green", hex: "#228B22" }],
  };
}

function filamentsState(quotes) {
  return {
    quotes,
    inputs: {
      capacityHoursPerDay: 8,
      productionSoonDays: 1,
      filaments: [{ id: "fil1", name: "Matte PLA", netGrams: 1000, spoolPrice: 500, colors: [] }],
    },
  };
}

test("a renamed colour shows its live name on the board, and the tick key keeps the stored one", () => {
  const product = colorProduct("p-color");
  const line = colorLine("l1", "p-color");
  line.colors = [
    { part: "case", materialId: "fil1", colorId: "c1", name: "Forest Green", hex: "#228B22" },
  ];
  const q = openQuote("q-rename", { lines: [line] });
  const state = filamentsState([q]);
  state.inputs.filaments[0].colors = [{ id: "c1", name: "Forest Charcoal", hex: "#101010" }];
  const opts = baseOpts({ findProduct: (id) => (id === "p-color" ? product : null) });
  const ui = Object.assign(createUi(), { prodView: "all", prodGroup: "color" });

  const panel = findNodes(productionView(state, ui, opts).board.open, "color-panel")[0];
  assert.ok(panel, "one colour panel");
  assert.equal(panel.title, "Forest Charcoal", "the board names the library's current colour");
  assert.equal(panel.hex, "#101010");

  /* The tick, its `completedPrints` key and the stock movement id are built from
     the stored record, so a rename must never change them. */
  const findFilament = (id) => state.inputs.filaments.find((f) => f.id === id) || null;
  const pieces = stockPiecesForLine(
    line,
    () => [{ key: "case", label: "Shell", materialId: "fil1" }],
    opts.findProduct,
    findFilament,
  );
  assert.equal(pieces.length, 1);
  assert.match(pieces[0].key, /Forest Green/);
  assert.doesNotMatch(pieces[0].key, /Forest Charcoal/);
});

test("a renamed colour shows its live name in a multi-part set's bits", () => {
  /* A set is picked part by part, so each part's bit names the colour it points
     at. Both come from the library, not from the stored line record. */
  const product = {
    id: "p-two",
    name: "Case",
    parts: [
      { id: "part1", name: "Shell", materialId: "fil1", minutes: 60 },
      { id: "part2", name: "Curve", materialId: "fil1", minutes: 30 },
    ],
    materialRequirements: [
      { id: "case", label: "Shell", materialId: "fil1" },
      { id: "curve", label: "Curve", materialId: "fil1" },
    ],
  };
  const line = colorLine("l1", "p-two");
  line.colors = [
    { part: "case", materialId: "fil1", colorId: "c1", name: "Forest Green", hex: "#228B22" },
    { part: "curve", materialId: "fil1", colorId: "c2", name: "Sun Yellow", hex: "#f5c400" },
  ];
  const q = openQuote("q-two", { lines: [line] });
  const state = filamentsState([q]);
  state.inputs.filaments[0].colors = [
    { id: "c1", name: "Forest Charcoal", hex: "#101010" },
    { id: "c2", name: "Sun Gold", hex: "#e0a800" },
  ];
  const opts = baseOpts({ findProduct: (id) => (id === "p-two" ? product : null) });
  const ui = Object.assign(createUi(), { prodView: "all", prodGroup: "owner" });

  const set = findNodes(productionView(state, ui, opts).board.open, "color-set")[0];
  assert.ok(set, "one colour set on the board");
  assert.equal(set.bits.length, 2, "one bit per part");
  assert.deepEqual(set.bits.map((b) => b.name), ["Forest Charcoal", "Sun Gold"], "each bit names the live colour");
  assert.deepEqual(set.bits.map((b) => b.hex), ["#101010", "#e0a800"], "and takes the live hex");
});

test("a renamed colour shows its live name in a plain line's colour text", () => {
  /* One part: the line's colours are one flat list, not a set. The bit text still
     reads the library. */
  const product = colorProduct("p-color");
  const line = colorLine("l1", "p-color");
  line.colors = [
    { part: "case", materialId: "fil1", colorId: "c1", name: "Forest Green", hex: "#228B22" },
  ];
  const q = openQuote("q-plain", { lines: [line] });
  const state = filamentsState([q]);
  state.inputs.filaments[0].colors = [{ id: "c1", name: "Forest Charcoal", hex: "#101010" }];
  const opts = baseOpts({ findProduct: (id) => (id === "p-color" ? product : null) });
  const ui = Object.assign(createUi(), { prodView: "all", prodGroup: "owner" });

  const set = findNodes(productionView(state, ui, opts).board.open, "color-set")[0];
  assert.ok(set, "one colour row on the board");
  assert.deepEqual(set.bits.map((b) => b.name), ["Forest Charcoal"], "the text names the live colour");
  assert.equal(set.bits[0].hex, "#101010", "and takes the live hex");
});

function findNodes(nodes, kind) {
  const out = [];
  function walk(list) {
    (list || []).forEach((node) => {
      if (!node) return;
      if (node.kind === kind) out.push(node);
      if (Array.isArray(node.children)) walk(node.children);
      if (node.status && node.status.kind === kind) out.push(node.status);
    });
  }
  walk(nodes);
  return out;
}

test("owner mode: one quote → one open card with quoteId, buyer, numberLabel, status, need", () => {
  const q = openQuote("q-owner", { buyer: "Ada Buyer", number: "KM00007" });
  const snap = productionView(
    { quotes: [q], inputs: { capacityHoursPerDay: 8, productionSoonDays: 1 } },
    Object.assign(createUi(), { prodView: "all", prodGroup: "owner" }),
    baseOpts(),
  );
  assert.ok(snap.board);
  assert.equal(snap.board.group, "owner");
  assert.equal(snap.board.open.length, 1);
  assert.equal(snap.board.done.length, 0);
  const card = snap.board.open[0];
  assert.equal(card.kind, "card");
  assert.equal(card.quoteId, "q-owner");
  assert.equal(card.buyer, "Ada Buyer");
  assert.equal(card.numberLabel, "KM00007");
  assert.equal(card.open, true);
  assert.equal(card.status?.quoteId, "q-owner");
  assert.ok(typeof card.needLabel === "string" && card.needLabel.length > 0);
  assert.notEqual(card.needLabel, "—");
});

test("fold map marks owner card closed → open:false", () => {
  const q = openQuote("q-fold");
  const snap = productionView(
    { quotes: [q], inputs: { capacityHoursPerDay: 8, productionSoonDays: 1 } },
    Object.assign(createUi(), { prodView: "all", prodGroup: "owner" }),
    baseOpts({ folds: { card: { "q-fold": true } } }),
  );
  assert.equal(snap.board.open[0].open, false);
});

test("completed quote with prodShowCompleted → done partition only", () => {
  const open = openQuote("q-open");
  const done = openQuote("q-done", { productionStatus: "Done", buyer: "Done Buyer" });
  const snap = productionView(
    { quotes: [open, done], inputs: { capacityHoursPerDay: 8, productionSoonDays: 1 } },
    Object.assign(createUi(), { prodView: "all", prodGroup: "owner", prodShowCompleted: true }),
    baseOpts(),
  );
  assert.equal(snap.board.open.map((n) => n.quoteId).join(","), "q-open");
  assert.equal(snap.board.done.length, 1);
  assert.equal(snap.board.done[0].kind, "card");
  assert.equal(snap.board.done[0].quoteId, "q-done");
  assert.equal(snap.board.done[0].finished, true);
});

test("colour mode: foldable color-panel with nested check", () => {
  const product = colorProduct("p-color");
  const q = openQuote("q-color", { lines: [colorLine("l1", "p-color")] });
  const snap = productionView(
    filamentsState([q]),
    Object.assign(createUi(), { prodView: "all", prodGroup: "color" }),
    baseOpts({ findProduct: (id) => (id === "p-color" ? product : null) }),
  );
  assert.equal(snap.board.group, "color");
  const panels = findNodes(snap.board.open, "color-panel");
  assert.ok(panels.length >= 1, "expected color-panel");
  assert.equal(typeof panels[0].open, "boolean");
  const checks = findNodes(panels, "check");
  assert.ok(checks.length >= 1, "expected nested check under color-panel");
  assert.ok(Array.isArray(checks[0].printKeys) && checks[0].printKeys.length > 0);
  assert.ok(Array.isArray(checks[0].ownerIds) && checks[0].ownerIds.includes("q-color"));
});

test("material mode: mat-panel / product-panel nesting for multi-material", () => {
  const product = {
    id: "p-multi",
    name: "Duo",
    parts: [
      { id: "a", name: "Shell", materialId: "fil1", minutes: 30 },
      { id: "b", name: "Inset", materialId: "fil2", minutes: 30 },
    ],
    materialRequirements: [
      { id: "shell", label: "Shell", materialId: "fil1" },
      { id: "inset", label: "Inset", materialId: "fil2" },
    ],
  };
  const q = openQuote("q-mat-board", {
    lines: [{
      id: "l1",
      name: "Duo",
      qty: 2,
      unitPrice: 100,
      productId: "p-multi",
      production: "PLA 60min",
    }],
  });
  const state = {
    quotes: [q],
    inputs: {
      capacityHoursPerDay: 8,
      productionSoonDays: 1,
      filaments: [
        { id: "fil1", name: "Matte PLA", netGrams: 1000, spoolPrice: 500, colors: [] },
        { id: "fil2", name: "Silk PLA", netGrams: 1000, spoolPrice: 600, colors: [] },
      ],
    },
  };
  const snap = productionView(
    state,
    Object.assign(createUi(), { prodView: "all", prodGroup: "material" }),
    baseOpts({ findProduct: (id) => (id === "p-multi" ? product : null) }),
  );
  assert.equal(snap.board.group, "material");
  const mats = findNodes(snap.board.open, "mat-panel");
  assert.ok(mats.length >= 2, "expected one mat-panel per material");
  mats.forEach((mat) => {
    assert.equal(typeof mat.open, "boolean");
    const products = findNodes(mat.children, "product-panel");
    assert.ok(products.length >= 1, "mat-panel nests product-panel");
  });
});

test("partial check → partial:true when some owners done", () => {
  const product = colorProduct("p-partial");
  const q1 = openQuote("q-partial-a", { buyer: "A", lines: [colorLine("l1", "p-partial")] });
  const q2 = openQuote("q-partial-b", { buyer: "B", number: "KM00002", lines: [colorLine("l2", "p-partial")] });
  const opts = baseOpts({ findProduct: (id) => (id === "p-partial" ? product : null) });
  const ui = Object.assign(createUi(), { prodView: "all", prodGroup: "color" });
  const before = productionView(filamentsState([q1, q2]), ui, opts);
  const check = findNodes(before.board.open, "check")[0];
  assert.ok(check, "precondition: shared color check");
  assert.equal(check.partial, false);
  assert.equal(check.checked, false);
  const keysForA = (check.printKeys || []).filter((key) => String(key).startsWith("l1\u001f") || String(key).includes("l1"));
  /* Prefer owner-scoped keys from the run; fall back to all keys if join shape differs. */
  q1.completedPrints = keysForA.length ? keysForA : check.printKeys.slice();
  const after = productionView(filamentsState([q1, q2]), ui, opts);
  const partial = findNodes(after.board.open, "check").find((node) => node.partial || node.checked);
  assert.ok(partial, "expected a check reflecting partial completion");
  assert.equal(partial.partial, true);
  assert.equal(partial.checked, false);
});

test("latest tip: no delivery hint; overload and soon carry tip strings", () => {
  const noDelivery = openQuote("q-tip-none", { deliveryDate: "" });
  const noneSnap = productionView(
    { quotes: [noDelivery], inputs: { capacityHoursPerDay: 8, productionSoonDays: 1 } },
    Object.assign(createUi(), { prodView: "all", prodGroup: "owner" }),
    baseOpts({ todayISO: "2025-12-01" }),
  );
  const noneLatest = noneSnap.board.open[0].latest;
  assert.match(String(noneLatest?.text || ""), /no delivery/i);
  assert.equal(noneLatest.tip == null || noneLatest.tip === "", true);

  const overload = openQuote("q-tip-late", {
    deliveryDate: "2025-12-02",
    lines: [{ qty: 1, unitPrice: 100, productId: "", production: "PLA 6000min" }],
  });
  const lateSnap = productionView(
    { quotes: [overload], inputs: { capacityHoursPerDay: 8, productionSoonDays: 1 } },
    Object.assign(createUi(), { prodView: "all", prodGroup: "owner" }),
    baseOpts({ todayISO: "2025-12-01" }),
  );
  const lateLatest = lateSnap.board.open[0].latest;
  assert.ok(String(lateLatest?.tip || "").length > 0, "overload tip");
  assert.match(String(lateLatest?.text || ""), /can't finish|in time/i);

  const soon = openQuote("q-tip-soon", {
    deliveryDate: "2025-12-03",
    lines: [{ qty: 1, unitPrice: 100, productId: "", production: "PLA 60min" }],
  });
  const soonSnap = productionView(
    { quotes: [soon], inputs: { capacityHoursPerDay: 8, productionSoonDays: 2 } },
    Object.assign(createUi(), { prodView: "all", prodGroup: "owner" }),
    baseOpts({ todayISO: "2025-12-01" }),
  );
  const soonLatest = soonSnap.board.open[0].latest;
  assert.ok(String(soonLatest?.tip || "").length > 0, "soon tip");
});

/* Completed orders (sent + paid + delivered) are closed to the shop's own schedule,
   for every role: production refuses the write, so the board paints their status and
   print boxes disabled rather than accepting a click that would deduct nothing.
   This is the production rule, not the editor's — a closed order's paper and
   statuses are editable (see `a completed order's status controls write`), and the
   merge keeps whatever a write sends. */
const COMPLETED = { orderStatus: "Quote Sent", payStatus: "Fully Paid", deliveryStatus: "Delivered" };

test("a completed order's status and print boxes are disabled; an open one's are not", () => {
  const product = colorProduct("p-color");
  const closed = openQuote("q-closed", { ...COMPLETED, lines: [colorLine("l1", "p-color")] });
  const open = openQuote("q-open", { lines: [colorLine("l2", "p-color")] });
  const findProduct = (id) => (id === "p-color" ? product : null);
  const snap = productionView(
    filamentsState([closed, open]),
    Object.assign(createUi(), { prodView: "all", prodGroup: "owner" }),
    baseOpts({ findProduct }),
  );
  const card = (id) => [...snap.board.open, ...snap.board.done].find((n) => n.quoteId === id);
  assert.equal(card("q-closed").status.disabled, true);
  assert.equal(card("q-open").status.disabled, false);
  const closedChecks = findNodes([card("q-closed")], "check");
  const openChecks = findNodes([card("q-open")], "check");
  assert.ok(closedChecks.length >= 1 && openChecks.length >= 1, "both orders paint a print box");
  assert.ok(closedChecks.every((c) => c.disabled === true));
  assert.ok(openChecks.every((c) => c.disabled === false));
});

/* The colour-set date box is the third control on a card. It used to stay live on
   a closed order, so only the handler stopped a change and the box still looked
   usable. It is shut now, like the status control, and its words name the reason:
   a closed order, or no delivery date to plan against. */
test("a completed order's colour-set date box is disabled, and says why", () => {
  const product = colorProduct("p-color");
  const closed = openQuote("q-closed-set", {
    ...COMPLETED,
    deliveryDate: "2025-12-10",
    lines: [colorLine("l1", "p-color")],
  });
  const open = openQuote("q-open-set", {
    deliveryDate: "2025-12-10",
    lines: [colorLine("l2", "p-color")],
  });
  const bare = openQuote("q-bare-set", { deliveryDate: "", lines: [colorLine("l3", "p-color")] });
  const findProduct = (id) => (id === "p-color" ? product : null);
  const snap = productionView(
    filamentsState([closed, open, bare]),
    Object.assign(createUi(), { prodView: "all", prodGroup: "owner" }),
    baseOpts({ findProduct }),
  );
  const card = (id) => [...snap.board.open, ...snap.board.done].find((n) => n.quoteId === id);
  const boxes = (id) => findNodes([card(id)], "set-date");

  assert.ok(boxes("q-closed-set").length >= 1, "the closed order still paints its dates");
  assert.ok(boxes("q-closed-set").every((b) => b.disabled === true), "a closed order's box is shut");
  assert.match(boxes("q-closed-set")[0].title, /Completed order/, "and says the order is closed");

  assert.ok(boxes("q-open-set").every((b) => b.disabled === false), "an open order's box stays live");
  assert.equal(boxes("q-open-set")[0].title, "", "and has nothing to explain");

  assert.ok(boxes("q-bare-set").every((b) => b.disabled === true), "no delivery date is its own reason");
  assert.match(boxes("q-bare-set")[0].title, /delivery date/, "and names that one");
});

/* The old order-level row is the fourth live control on a card, and it stayed live
   on a closed order like the colour-set box did: only the writer refused, so the
   row still looked usable. It is shut now, with the same words, for every role. */
test("a completed order's legacy production date row is disabled, and says why", () => {
  const closed = openQuote("q-closed-legacy", {
    ...COMPLETED,
    production: [{ id: "e-closed", date: "2025-12-02", minutes: 60 }],
  });
  const open = openQuote("q-open-legacy", {
    production: [{ id: "e-open", date: "2025-12-02", minutes: 60 }],
  });
  const snap = productionView(
    filamentsState([closed, open]),
    Object.assign(createUi(), { prodView: "all", prodGroup: "owner" }),
    baseOpts(),
  );
  const card = (id) => [...snap.board.open, ...snap.board.done].find((n) => n.quoteId === id);
  const rows = (id) => findNodes([card(id)], "legacy-date");

  assert.equal(rows("q-closed-legacy").length, 1, "the closed order still paints its old row");
  assert.equal(rows("q-closed-legacy")[0].disabled, true, "the row is shut");
  assert.equal(
    rows("q-closed-legacy")[0].title,
    "Completed order — the schedule stays as issued",
    "and names the closed order, not a missing delivery date",
  );

  assert.equal(rows("q-open-legacy")[0].disabled, false, "an open order's row stays live");
  assert.equal(rows("q-open-legacy")[0].title, "", "and has nothing to explain");
});

test("by color: finished orders are partitioned away, so a run's box is disabled exactly when its owners are completed", () => {
  const product = colorProduct("p-color");
  const findProduct = (id) => (id === "p-color" ? product : null);
  const closedA = openQuote("q-a", { ...COMPLETED, lines: [colorLine("l1", "p-color")] });
  const closedB = openQuote("q-b", { ...COMPLETED, lines: [colorLine("l2", "p-color")] });
  const open = openQuote("q-c", { lines: [colorLine("l3", "p-color")] });
  const snap = productionView(
    filamentsState([closedA, closedB, open]),
    Object.assign(createUi(), { prodView: "all", prodGroup: "color" }),
    baseOpts({ findProduct }),
  );
  const live = findNodes(snap.board.open, "check");
  const shut = findNodes(snap.board.done, "check");
  assert.ok(live.length >= 1 && shut.length >= 1, "both partitions paint a print box");
  assert.ok(live.every((c) => c.disabled === false), "the open order's box stays live");
  assert.ok(shut.every((c) => c.disabled === true), "the completed orders' boxes are disabled");
});

test("the production peel defaults a missing disabled flag (an older blob's snapshot still renders)", async () => {
  const src = await readFile(new URL("../components/shop/production-panel.tsx", import.meta.url), "utf8");
  assert.match(src, /disabled\?: boolean;[\s\S]{0,200}kind: "check"|kind: "check";[\s\S]{0,200}disabled\?: boolean;/);
  assert.match(src, /disabled=\{!!check\.disabled\}/);
  assert.match(src, /disabled=\{!!node\.disabled\}/);
  /* The old order-level row is shut too: its day, its minutes and its remove button
     all read the view's flag, and carry its reason. */
  assert.equal(
    (src.match(/disabled=\{!!entry\.disabled\}/g) || []).length,
    3,
    "the day, the minutes and the remove button are shut",
  );
  assert.match(src, /title=\{entry\.title \|\| undefined\}/);
  /* One copy of the sentence a shut control carries, as the blob keeps one: a
     wording change is one edit, and the two controls cannot drift apart. */
  assert.equal(
    (src.match(/Completed orders cannot be changed/g) || []).length,
    1,
    "the press sentence is written once",
  );
  assert.match(src, /title=\{disabled \? CLOSED_PRESS_TITLE : undefined\}/);
  assert.match(src, /title=\{node\.disabled \? CLOSED_PRESS_TITLE : undefined\}/);
});

/* The view hands the panel a figure, a label and a nullable pill; nothing in the type
   checker notices if the panel stops reading them (the props are optional, so
   dropping them leaves the build clean and the shelf invisible). Two halves, pinned
   as source: the colour-panel summary renders the grams and the pill, and the view
   leaves all of them empty for a colour the ledger has never seen. */
test("the colour panel renders the grams and the Low/Out pill", async () => {
  const src = await readFile(new URL("../components/shop/production-panel.tsx", import.meta.url), "utf8");
  /* With the brace, and the end searched from there: the fold-name helpers near the
     top mention both kinds before either render branch. */
  const start = src.indexOf('if (node.kind === "color-panel") {');
  const colorBranch = src.slice(
    start,
    src.indexOf('if (node.kind === "color-product") {', start),
  );
  assert.ok(colorBranch.length > 0, "expected the colour-panel branch");
  assert.match(colorBranch, /\{node\.gramLabel \? \(/);
  assert.match(colorBranch, /<TonePill tone=\{node\.lowStock\.tone\}>\{node\.lowStock\.label\}<\/TonePill>/);
  assert.doesNotMatch(src, /onHandTitle/, "the unused hover title is gone, not left beside the pill");

  const view = await readFile(new URL("../lib/view-production.mjs", import.meta.url), "utf8");
  assert.match(view, /gramLabel: grams == null \? "" : Math\.round\(grams\) \+ " g"/);
  assert.match(view, /lowStock: lowStockOf\(grams, ctx\.warnGrams\)/);
});