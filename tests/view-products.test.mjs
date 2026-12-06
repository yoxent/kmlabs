import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createUi } from "../lib/presentation-state.mjs";
import { deriveRates } from "../lib/shop-model.mjs";
import { productsView } from "../lib/view-products.mjs";

test("view-products formats through display-format, not local copies", async () => {
  const src = await readFile(new URL("../lib/view-products.mjs", import.meta.url), "utf8");
  assert.match(src, /from "\.\/display-format\.mjs"/);
  assert.doesNotMatch(src, /function (cents|displayedLines|gramsLoose|moneyOrDash)\(/);
});

test("view-products takes the breakdown from view-product-breakdown", async () => {
  const src = await readFile(new URL("../lib/view-products.mjs", import.meta.url), "utf8");
  assert.match(src, /from "\.\/view-product-breakdown\.mjs"/);
  assert.doesNotMatch(src, /function (breakdownRowsFor|productDisplayTotals)\(/);
});

function sampleProduct(overrides) {
  return {
    id: "p1",
    name: "Case",
    laborCost: 20,
    laborBasis: "per_unit",
    roundPrice: true,
    showInOrderForm: false,
    batchQuantity: 12,
    successfulQuantity: 12,
    design: 0,
    hardware: 0,
    finishing: 0,
    packaging: 0,
    other: 0,
    otherCosts: [{ id: "o1", name: "", amount: 0 }],
    printerId: "pr1",
    parts: [{
      id: "t1",
      name: "Part 1",
      minutes: 30,
      durationBasis: "per_unit",
      assemblyMin: 0,
      assemblyBasis: "per_unit",
      isPrintText: false,
    }],
    materialRequirements: [{
      id: "m1",
      label: "Part 1",
      grams: 10,
      materialId: "pla",
      measurementBasis: "per_unit",
    }],
    ...overrides,
  };
}

function sampleState(products) {
  return {
    products: products || [sampleProduct()],
    texts: [{ id: "tx1", text: "Hello" }],
    inputs: {
      filaments: [{ id: "pla", name: "PLA", spoolPrice: 1000, netGrams: 1000, colors: [] }],
      printers: [{
        id: "pr1",
        name: "A1",
        powerW: 100,
        price: 10000,
        lifeHours: 5000,
        maintenancePerHour: 1,
      }],
    },
  };
}

test("view-products exports only productsView", async () => {
  const src = await readFile(new URL("../lib/view-products.mjs", import.meta.url), "utf8");
  const exports = [...src.matchAll(/^export (?:async )?(?:function|const|let|var|class) ([A-Za-z0-9_$]+)/gm)].map(
    (m) => m[1],
  );
  assert.deepEqual(exports, ["productsView"]);
});

test("module source has no DOM APIs", async () => {
  const src = await readFile(new URL("../lib/view-products.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(src, /\bdocument\b/);
  assert.doesNotMatch(src, /\bwindow\b/);
  assert.doesNotMatch(src, /\binnerHTML\b/);
});

test("empty catalog is an empty descriptor", () => {
  const ui = createUi();
  const snap = productsView(sampleState([]), ui, { rates: deriveRates({}) });
  assert.equal(snap.cards.length, 0);
  assert.equal(snap.empty?.kind, "none");
  assert.equal(snap.foldDisabled, true);
});

test("search miss is no-match", () => {
  const ui = createUi();
  ui.search = "zzz";
  const snap = productsView(sampleState(), ui, { rates: deriveRates({}) });
  assert.equal(snap.cards.length, 0);
  assert.equal(snap.empty?.kind, "no-match");
});

test("the category overview counts every product, never the filtered list", () => {
  const products = [
    sampleProduct({ id: "p1", name: "Case", category: "Planters" }),
    sampleProduct({ id: "p2", name: "Vase", category: "Home" }),
    sampleProduct({ id: "p3", name: "Tray", category: "  Planters " }),
    sampleProduct({ id: "p4", name: "Coin", category: "" }),
  ];
  const ui = createUi();
  ui.productCategory = "Planters";
  const snap = productsView(sampleState(products), ui, { rates: deriveRates({}) });

  /* A chip's own count must survive being picked, so counts come from `products`
     and the cards from the filtered list. */
  assert.deepEqual(snap.categories, [
    { name: "Home", count: 1 },
    { name: "Planters", count: 2 },
  ]);
  assert.equal(snap.categoryFilter, "Planters");
  assert.deepEqual(snap.cards.map((c) => c.id), ["p1", "p3"]);
  assert.equal(snap.cards[0].category, "Planters");
});

test("a category that holds nothing is no-match, not an empty catalog", () => {
  const ui = createUi();
  ui.productCategory = "Garden";
  const snap = productsView(sampleState(), ui, { rates: deriveRates({}) });
  assert.equal(snap.cards.length, 0);
  assert.equal(snap.empty?.kind, "no-match");
  assert.equal(snap.categoryFilter, "Garden", "the panel can name the empty category");
});

test("cards carry meta labels and open state", () => {
  const ui = createUi();
  ui.open.p1 = true;
  const snap = productsView(sampleState(), ui, { rates: deriveRates({}) });
  assert.equal(snap.cards.length, 1);
  assert.equal(snap.cards[0].open, true);
  assert.equal(snap.cards[0].name, "Case");
  assert.ok(snap.cards[0].meta.gramsLabel.includes("g"));
  assert.ok(snap.cards[0].meta.minutesLabel.length > 0);
  assert.equal(snap.expandAll, false);
});

test("duplicate names flag both cards", () => {
  const ui = createUi();
  const snap = productsView(
    sampleState([
      sampleProduct({ id: "a", name: "Same" }),
      sampleProduct({ id: "b", name: "Same" }),
    ]),
    ui,
    { rates: deriveRates({}) },
  );
  assert.equal(snap.cards[0].nameDuplicate, true);
  assert.equal(snap.cards[1].nameDuplicate, true);
});

test("labor zero sets laborFree", () => {
  const ui = createUi();
  const snap = productsView(
    sampleState([sampleProduct({ laborCost: 0 })]),
    ui,
    { rates: deriveRates({}) },
  );
  assert.equal(snap.cards[0].laborFree, true);
});

test("texts list is sorted by name helper", () => {
  const ui = createUi();
  const snap = productsView(
    {
      ...sampleState([]),
      texts: [
        { id: "2", text: "Zebra" },
        { id: "1", text: "Alpha" },
      ],
    },
    ui,
    { rates: deriveRates({}) },
  );
  assert.deepEqual(
    snap.texts.items.map((t) => t.text),
    ["Alpha", "Zebra"],
  );
  assert.match(snap.texts.summary, /2 preset/);
});

test("selectNameId only survives when the product is visible", () => {
  const ui = createUi();
  ui.search = "case";
  const hit = productsView(sampleState(), ui, {
    rates: deriveRates({}),
    selectNameId: "p1",
  });
  assert.equal(hit.selectNameId, "p1");
  ui.search = "missing";
  const miss = productsView(sampleState(), ui, {
    rates: deriveRates({}),
    selectNameId: "p1",
  });
  assert.equal(miss.selectNameId, "");
});
