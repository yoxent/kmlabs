/* Production ticks move weight (Task 3 of docs/superpowers/plans/2026-12-07-inventory.md,
   decisions 7 and 8 of docs/superpowers/specs/2026-12-06-inventory-design.md).

   These run the real pieces end to end: view-production's `stockPiecesForLine`
   builds the pieces the board ticks on, `applyProductionPrints` / Done / the save
   diff turn ticked keys into movements, and `onHandGrams` reads the ledger back.
   Nothing here stubs the ledger, so a check that passes has moved real grams. */

import test from "node:test";
import assert from "node:assert/strict";
import {
  applyProductionPrints,
  applyStockChange,
  applyStockForSave,
  completeAllPrintsWithStock,
  normalizePrintStamps,
} from "../lib/domain-production-prints.mjs";
import { onHandGrams, activeSkippedCount } from "../lib/domain-inventory.mjs";
import { stockPiecesForLine } from "../lib/view-production.mjs";

const AT = "2026-12-07T03:00:00.000Z";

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

/* Case 30 g + Lid 10 g per piece, both in PLA+. */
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

function quote(extra) {
  return Object.assign(
    {
      id: "q1",
      number: "KM00001",
      buyer: "Jane",
      orderStatus: "Pending",
      payStatus: "Pending",
      deliveryStatus: "Pending",
      productionStatus: "Pending",
      completedPrints: [],
      production: [],
      statusDates: {},
      lines: [line()],
    },
    extra,
  );
}

function stock(over) {
  return Object.assign(
    {
      piecesOf: (l) => stockPiecesForLine(l, partsOf, findProduct, findFilament),
      productOf: (l) => (l && l.productId ? findProduct(l.productId) : null),
      filaments: FILAMENTS,
      labelOf: (q) => q.number + " · " + q.buyer,
      role: "kmlabs",
      at: AT,
    },
    over,
  );
}

function receive(grams, over) {
  return Object.assign(
    {
      id: "mv-recv-1",
      materialId: "fA",
      colorId: "c1",
      materialName: "PLA+",
      colorName: "Black",
      hex: "#111111",
      deltaGrams: grams,
      kind: "receive",
      role: "kmlabs",
      at: AT,
    },
    over,
  );
}

function shop(q, grams = 1000) {
  return {
    quotes: [q],
    current: null,
    inputs: { filaments: FILAMENTS },
    inventory: {
      warnGrams: 250,
      movements: grams ? [receive(grams)] : [],
      skipped: [],
    },
  };
}

const keysOf = (q) => stock().piecesOf(q.lines[0]).map((p) => p.key);
const [CASE_KEY, LID_KEY] = keysOf(quote());
const grams = (state) => onHandGrams(state.inventory.movements, "fA", "c1");

function tick(state, keys, checked, extra) {
  return applyProductionPrints(state, {
    checked,
    today: "2026-12-07",
    stock: stock(),
    owners: [{ quoteId: "q1", keys, minutes: 10, allKeys: [CASE_KEY, LID_KEY] }],
    ...extra,
  });
}

/* ---------- the tick's own time ---------- */

test("a tick stamps its key with the write's time, and an untick deletes the stamp", () => {
  const q = quote();
  const state = shop(q);
  tick(state, [CASE_KEY], true);
  assert.deepEqual(q.printsAt, { [CASE_KEY]: AT }, "the stamp is what makes a silent tick decidable");
  tick(state, [CASE_KEY], false);
  assert.deepEqual(q.printsAt, {}, "a key the record no longer ticks keeps no stamp");

  const later = "2026-12-09T07:00:00.000Z";
  tick(state, [CASE_KEY], true, { stock: stock({ at: later }) });
  assert.deepEqual(q.printsAt, { [CASE_KEY]: later }, "a re-tick is a new tick, not the old one");
});

test("a skipped tick keeps its stamp, because the stamp describes the tick, not the weight", () => {
  const q = quote();
  const state = shop(q);
  tick(state, [CASE_KEY], true, { stock: stock({ productOf: () => null }) });
  assert.equal(activeSkippedCount(state.inventory.skipped), 1);
  assert.deepEqual(q.printsAt, { [CASE_KEY]: AT });
});

test("a test quote's practice tick takes no stamp, because it writes no weight", () => {
  const q = quote({ isTest: true });
  const state = shop(q);
  tick(state, [CASE_KEY], true);
  assert.deepEqual(q.completedPrints, [CASE_KEY]);
  assert.deepEqual(q.printsAt, {});
});

test("normalizePrintStamps keeps only stamps for keys the record ticks", () => {
  assert.deepEqual(
    normalizePrintStamps({ [CASE_KEY]: AT, [LID_KEY]: AT, gone: AT, empty: "" }, [CASE_KEY]),
    { [CASE_KEY]: AT },
    "a leftover stamp for an unticked key and a blank value are both dropped",
  );
  assert.deepEqual(normalizePrintStamps(null, [CASE_KEY]), {});
});

/* ---------- the pieces themselves ---------- */

test("the stock pieces carry the part and library color, and the key is unchanged by them", () => {
  const pieces = stockPiecesForLine(line(), partsOf, findProduct, findFilament);
  assert.equal(pieces.length, 2);
  assert.deepEqual(
    pieces.map((p) => [p.partKey, p.colorId]),
    [["r1", "c1"], ["r2", "c1"]],
  );
  // The key is exactly the seven-field join: adding partKey/colorId must not move it,
  // or every stored completedPrints list would stop matching its pieces. (A line with
  // two parts and no stored sets reads as one synthetic set, "cw-draft".)
  const p = pieces[0];
  assert.equal(p.wayId, "cw-draft");
  assert.equal(
    p.key,
    ["l1", "cw-draft", "Case", "#111111", "Black", "fA", ""].join("\u001f"),
  );
});

/* ---------- tick and untick ---------- */

test("checking a piece takes its grams in the same call, unchecking gives exactly that back", () => {
  const q = quote();
  const state = shop(q);
  const r = tick(state, [CASE_KEY], true);
  assert.equal(r.ok, true);
  assert.deepEqual(q.completedPrints, [CASE_KEY]);
  assert.equal(grams(state), 1000 - 60, "2 pieces x 30 g");
  const consume = state.inventory.movements.find((m) => m.kind === "consume");
  assert.equal(consume.quoteId, "q1");
  assert.equal(consume.printKey, CASE_KEY);
  assert.equal(consume.label, "KM00001 · Jane");
  assert.equal(consume.id, "consume:q1:" + CASE_KEY + ":0");

  tick(state, [CASE_KEY], false);
  assert.deepEqual(q.completedPrints, []);
  assert.equal(grams(state), 1000);
  assert.equal(state.inventory.movements.filter((m) => m.kind === "reverse").length, 1);
});

test("a paid and an unpaid order both deduct", () => {
  for (const payStatus of ["Pending", "DP paid", "Fully Paid"]) {
    const q = quote({ payStatus });
    const state = shop(q);
    tick(state, [CASE_KEY], true);
    assert.equal(grams(state), 940, payStatus);
  }
});

test("a completed order is refused: no tick, no movement, nothing mutates", () => {
  const q = quote({ orderStatus: "Quote Sent", payStatus: "Fully Paid", deliveryStatus: "Delivered" });
  const state = shop(q);
  const before = JSON.stringify(state);
  const r = tick(state, [CASE_KEY], true);
  assert.equal(r.ok, false);
  assert.equal(JSON.stringify(state), before);
  // and the unticking direction is refused too
  q.completedPrints = [CASE_KEY];
  const after = JSON.stringify(state);
  assert.equal(tick(state, [CASE_KEY], false).ok, false);
  assert.equal(JSON.stringify(state), after);
});

test("a test quote ticks as before but writes no consume and no skip", () => {
  const q = quote({ isTest: true });
  const state = shop(q);
  tick(state, [CASE_KEY], true);
  assert.deepEqual(q.completedPrints, [CASE_KEY], "the tick itself still works");
  assert.equal(grams(state), 1000);
  assert.equal(state.inventory.movements.length, 1, "only the receive");
  assert.deepEqual(state.inventory.skipped, []);
});

test("a quote flipped to a test after ticking still gets its weight back on untick", () => {
  const q = quote();
  const state = shop(q);
  tick(state, [CASE_KEY], true);
  assert.equal(grams(state), 940);
  q.isTest = true;
  tick(state, [CASE_KEY], false);
  assert.equal(grams(state), 1000, "the active consume is reversed even though the quote is a test now");
});

test("a stale tab that erased the tick cannot make the next tick take the grams twice", () => {
  const q = quote();
  const state = shop(q);
  tick(state, [CASE_KEY], true);
  q.completedPrints = []; // the stale write erased the tick, not the movement
  tick(state, [CASE_KEY], true);
  assert.equal(grams(state), 940, "still deducted once");
  assert.equal(state.inventory.movements.filter((m) => m.kind === "consume").length, 1);
  tick(state, [CASE_KEY], false);
  assert.equal(grams(state), 1000, "one untick reverses the one consume");
  assert.equal(state.inventory.movements.filter((m) => m.kind === "reverse").length, 1);
});

test("re-ticking after a clean untick takes the grams again (next consume slot)", () => {
  const q = quote();
  const state = shop(q);
  tick(state, [CASE_KEY], true);
  tick(state, [CASE_KEY], false);
  tick(state, [CASE_KEY], true);
  assert.equal(grams(state), 940);
  assert.ok(state.inventory.movements.some((m) => m.id === "consume:q1:" + CASE_KEY + ":1"));
});

test("ticking a key that is already ticked writes nothing", () => {
  const q = quote({ completedPrints: [CASE_KEY] });
  const state = shop(q);
  tick(state, [CASE_KEY], true);
  assert.equal(state.inventory.movements.length, 1);
});

test("unticking work done before inventory existed invents no stock", () => {
  const q = quote({ completedPrints: [CASE_KEY] });
  const state = shop(q);
  tick(state, [CASE_KEY], false);
  assert.equal(grams(state), 1000);
  assert.equal(state.inventory.movements.length, 1);
});

test("a color nobody has received is a skip, the tick still works, and unticking clears the skip", () => {
  const q = quote();
  const state = shop(q, 0); // nothing tracked
  tick(state, [CASE_KEY], true);
  assert.deepEqual(q.completedPrints, [CASE_KEY]);
  assert.equal(state.inventory.movements.length, 0);
  assert.equal(activeSkippedCount(state.inventory.skipped), 1);
  tick(state, [CASE_KEY], false);
  assert.equal(activeSkippedCount(state.inventory.skipped), 0);
});

test("a line on a deleted product is a skip, never a guess", () => {
  const q = quote();
  const state = shop(q);
  const gone = stock({ productOf: () => null, piecesOf: (l) => stockPiecesForLine(l, partsOf, findProduct, findFilament) });
  tick(state, [CASE_KEY], true, { stock: gone });
  assert.equal(grams(state), 1000);
  assert.equal(activeSkippedCount(state.inventory.skipped), 1);
});

test("a key that matches no piece is a skip", () => {
  const q = quote();
  const state = shop(q);
  const out = applyStockChange(state, q, { ticked: ["not-a-real-key"], unticked: [] }, stock());
  assert.equal(out.movements, 0);
  assert.equal(activeSkippedCount(state.inventory.skipped), 1);
});

test("with no stock context the tick behaves as before and the ledger is untouched", () => {
  const q = quote();
  const state = shop(q);
  const before = JSON.stringify(state.inventory);
  applyProductionPrints(state, {
    checked: true,
    today: "2026-12-07",
    owners: [{ quoteId: "q1", keys: [CASE_KEY], minutes: 10, allKeys: [CASE_KEY, LID_KEY] }],
  });
  assert.deepEqual(q.completedPrints, [CASE_KEY]);
  assert.equal(JSON.stringify(state.inventory), before);
});

test("a state with no inventory yet gets an empty ledger instead of a crash", () => {
  const q = quote();
  const state = { quotes: [q], current: null };
  tick(state, [CASE_KEY], true);
  assert.deepEqual(q.completedPrints, [CASE_KEY]);
  assert.equal(state.inventory.warnGrams, 250);
  assert.equal(activeSkippedCount(state.inventory.skipped), 1, "untracked, so skipped");
});

test("a piece that rounds to 0 g writes no movement and no skip", () => {
  const tiny = { ...PRODUCT, materialRequirements: [{ ...PRODUCT.materialRequirements[0], grams: 0.2 }, PRODUCT.materialRequirements[1]] };
  const q = quote({ lines: [line({ qty: 1 })] });
  const state = shop(q);
  const custom = stock({
    productOf: () => tiny,
    piecesOf: (l) => stockPiecesForLine(l, partsOf, findProduct, findFilament),
  });
  tick(state, [CASE_KEY], true, { stock: custom });
  assert.equal(state.inventory.movements.length, 1);
  assert.deepEqual(state.inventory.skipped, []);
});

/* ---------- Done ---------- */

test("Done deducts only the pieces not already ticked", () => {
  const q = quote({ completedPrints: [CASE_KEY] });
  const state = shop(q);
  // the case was ticked by hand earlier and took its weight
  tick(state, [CASE_KEY], false);
  tick(state, [CASE_KEY], true);
  assert.equal(grams(state), 940);
  const r = completeAllPrintsWithStock(state, q, [CASE_KEY, LID_KEY], stock());
  assert.equal(r.ok, true);
  assert.deepEqual(r.ticked, [LID_KEY]);
  assert.equal(grams(state), 940 - 20, "only the lid: 2 x 10 g");
  assert.equal(state.inventory.movements.filter((m) => m.kind === "consume" && m.printKey === CASE_KEY).length, 1);
});

test("Done on a second call is a no-op", () => {
  const q = quote();
  const state = shop(q);
  completeAllPrintsWithStock(state, q, [CASE_KEY, LID_KEY], stock());
  const once = grams(state);
  assert.equal(once, 1000 - 60 - 20);
  const r = completeAllPrintsWithStock(state, q, [CASE_KEY, LID_KEY], stock());
  assert.equal(r.changed, false);
  assert.equal(grams(state), once);
});

test("Done on a completed order is refused, and on a test quote ticks without weight", () => {
  const done = quote({ orderStatus: "Quote Sent", payStatus: "Fully Paid", deliveryStatus: "Delivered" });
  const s1 = shop(done);
  const before = JSON.stringify(s1);
  assert.equal(completeAllPrintsWithStock(s1, done, [CASE_KEY, LID_KEY], stock()).ok, false);
  assert.equal(JSON.stringify(s1), before);

  const test_ = quote({ isTest: true });
  const s2 = shop(test_);
  completeAllPrintsWithStock(s2, test_, [CASE_KEY, LID_KEY], stock());
  assert.deepEqual(test_.completedPrints, [CASE_KEY, LID_KEY]);
  assert.equal(grams(s2), 1000);
  assert.deepEqual(s2.inventory.skipped, []);
});

/* ---------- the Quotation save ---------- */

test("save: newly ticked keys deduct and newly removed keys reverse, in one pass", () => {
  const stored = quote({ completedPrints: [CASE_KEY] });
  const state = shop(stored);
  tick(state, [CASE_KEY], false);
  tick(state, [CASE_KEY], true); // the stored record's tick, with its consume
  assert.equal(grams(state), 940);

  const draft = quote({ completedPrints: [LID_KEY] }); // drops the case, adds the lid
  applyStockForSave(state, stored, draft, stock());
  assert.equal(grams(state), 1000 - 20, "case given back (60 g), lid taken (20 g)");
});

test("save: a draft with the same ticks as the record writes nothing", () => {
  const stored = quote({ completedPrints: [CASE_KEY] });
  const state = shop(stored);
  const before = JSON.stringify(state.inventory);
  const out = applyStockForSave(state, stored, quote({ completedPrints: [CASE_KEY] }), stock());
  assert.deepEqual(out, { movements: 0, skipped: 0 });
  assert.equal(JSON.stringify(state.inventory), before);
});

test("save: a brand-new quote saved with ticks deducts them", () => {
  const draft = quote({ completedPrints: [CASE_KEY, LID_KEY] });
  const state = shop(draft);
  applyStockForSave(state, null, draft, stock());
  assert.equal(grams(state), 1000 - 60 - 20);
});

test("save: a test quote saved with ticks writes no weight", () => {
  const draft = quote({ completedPrints: [CASE_KEY], isTest: true });
  const state = shop(draft);
  applyStockForSave(state, null, draft, stock());
  assert.equal(grams(state), 1000);
});
