/* §3 of docs/superpowers/specs/2026-12-08-first-order-flow-tightening.md:
   the quote-time stock warning.

   These run the real builders end to end: view-production's `stockPiecesForLine`
   makes the pieces Production ticks, `piecesForKeys` turns them into grams, and
   `stockPreflight` compares that with a real ledger. Nothing is stubbed, so a
   passing check has put real grams against a real shelf. The warning is advice:
   no movement is written here, and no row blocks a save. */
import test from "node:test";
import assert from "node:assert/strict";
import { stockPreflight } from "../lib/domain-inventory.mjs";
import { stockPiecesForLine } from "../lib/view-production.mjs";

const AT = "2026-12-08T03:00:00.000Z";

const FILAMENTS = [
  {
    id: "fA",
    name: "PLA+",
    netGrams: 1000,
    colors: [
      { id: "c1", name: "Black", hex: "#111111" },
      { id: "c2", name: "White", hex: "#FFFFFF" },
    ],
  },
];

/* Case 30 g + Lid 10 g per piece, both PLA+. */
const PRODUCT = {
  id: "p1",
  name: "Box",
  batchQuantity: 1,
  parts: [
    { id: "pt1", name: "Case", minutes: 10, materialId: "fA" },
    { id: "pt2", name: "Lid", minutes: 5, materialId: "fA" },
  ],
  materialRequirements: [
    { id: "r1", label: "Case", grams: 30, materialId: "fA", measurementBasis: "per_unit" },
    { id: "r2", label: "Lid", grams: 10, materialId: "fA", measurementBasis: "per_unit" },
  ],
};

function partsOf(line) {
  if (!line || line.productId !== PRODUCT.id) return [];
  return PRODUCT.materialRequirements.map((req, i) => ({
    key: req.id,
    label: req.label,
    materialId: req.materialId,
    printPart: PRODUCT.parts[i] || null,
  }));
}
const findProduct = (id) => (id === PRODUCT.id ? PRODUCT : null);
const findFilament = (id) => FILAMENTS.find((f) => f.id === id) || null;

/* Two pieces a unit: 80 g for the line at qty 2. */
function line(extra) {
  return Object.assign(
    {
      id: "l1",
      name: "Box",
      qty: 2,
      productId: "p1",
      colors: [
        { part: "r1", colorId: "c1", name: "Black", hex: "#111111" },
        { part: "r2", colorId: "c1", name: "Black", hex: "#111111" },
      ],
    },
    extra,
  );
}

function receive(grams, colorId, extra) {
  const white = colorId === "c2";
  return Object.assign(
    {
      id: "mv-recv-" + colorId,
      materialId: "fA",
      colorId: colorId,
      materialName: "PLA+",
      colorName: white ? "White" : "Black",
      hex: white ? "#FFFFFF" : "#111111",
      deltaGrams: grams,
      kind: "receive",
      role: "kmlabs",
      at: AT,
    },
    extra,
  );
}

function inventory(movements, warnGrams) {
  return {
    warnGrams: warnGrams == null ? 250 : warnGrams,
    movements: movements || [],
    skipped: [],
  };
}

function ctx(inv, over) {
  return Object.assign(
    {
      piecesOf: (l) => stockPiecesForLine(l, partsOf, findProduct, findFilament),
      productOf: (l) => (l && l.productId ? findProduct(l.productId) : null),
      filaments: FILAMENTS,
      inventory: inv,
      warnGrams: 250,
    },
    over,
  );
}

const blackShelf = (grams, warn) => ctx(inventory([receive(grams, "c1")], warn));

test("a shelf that covers the order says nothing", () => {
  const out = stockPreflight([line()], blackShelf(1000));
  assert.deepEqual(out.rows, []);
  assert.equal(out.text, "");
});

test("the warning names the colour and both figures, and reads Low", () => {
  const out = stockPreflight([line()], blackShelf(100));
  assert.equal(out.rows.length, 1);
  assert.deepEqual(out.rows[0], {
    materialName: "PLA+",
    colorName: "Black",
    needGrams: 80,
    onHandGrams: 100,
    afterGrams: 20,
    label: "Low",
  });
  assert.equal(out.text, "Black would go Low — needs 80 g and 100 g is on hand.");
});

test("the shelf's own boundary decides: exactly warn is Low, one gram over is quiet", () => {
  assert.equal(stockPreflight([line()], blackShelf(330)).rows[0].label, "Low");
  assert.equal(stockPreflight([line()], blackShelf(330)).rows[0].afterGrams, 250);
  assert.deepEqual(stockPreflight([line()], blackShelf(331)).rows, []);
});

test("a shelf shorter than the order would run out, not merely go Low", () => {
  const out = stockPreflight([line()], blackShelf(40));
  assert.equal(out.rows[0].label, "Out");
  assert.equal(out.rows[0].afterGrams, -40);
  assert.equal(out.text, "Black would run out — needs 80 g and 40 g is on hand.");
});

test("a colour nobody counted is silent — that is Inventory's skip, not a shelf", () => {
  const out = stockPreflight([line()], ctx(inventory([])));
  assert.deepEqual(out.rows, []);
});

test("colours are summed per shelf, and the worst one is the line that shows", () => {
  const twoColours = line({
    colors: [
      { part: "r1", colorId: "c1", name: "Black", hex: "#111111" },
      { part: "r2", colorId: "c2", name: "White", hex: "#FFFFFF" },
    ],
  });
  const out = stockPreflight(
    [twoColours],
    ctx(inventory([receive(10, "c1"), receive(200, "c2")])),
  );
  assert.deepEqual(out.rows.map((r) => [r.colorName, r.needGrams, r.afterGrams, r.label]), [
    ["Black", 60, -50, "Out"],
    ["White", 20, 180, "Low"],
  ]);
  assert.equal(out.text, "Black would run out — needs 60 g and 10 g is on hand. +1 more");
});

test("every line of the draft counts toward the same shelf", () => {
  const out = stockPreflight([line({ id: "l1" }), line({ id: "l2" })], blackShelf(100));
  assert.equal(out.rows[0].needGrams, 160);
  assert.equal(out.text, "Black would run out — needs 160 g and 100 g is on hand.");
});

test("a piece with no quantity adds no grams", () => {
  const out = stockPreflight(
    [line({ colors: [] })],
    ctx(inventory([receive(10, "c1")]), {
      piecesOf: () => [
        {
          key: "k1",
          qty: 0,
          partKey: "r1",
          materialId: "fA",
          colorId: "c1",
          hex: "#111111",
        },
      ],
    }),
  );
  assert.deepEqual(out.rows, []);
});

test("a missing threshold only warns when the shelf is empty, never for Low", () => {
  const quiet = stockPreflight([line()], ctx(inventory([receive(100, "c1")]), { warnGrams: 0 }));
  assert.deepEqual(quiet.rows, []);
  const out = stockPreflight([line()], ctx(inventory([receive(40, "c1")]), { warnGrams: undefined }));
  assert.equal(out.rows[0].label, "Out");
});
