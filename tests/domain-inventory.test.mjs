import test from "node:test";
import assert from "node:assert/strict";
import {
  onHandGrams,
  inventoryStatus,
  trackedInventoryRows,
  matchLibraryColor,
  piecesForKeys,
  stockShortfalls,
  consumeMovements,
  reverseMovements,
  dismissSkipped,
  deductSkipped,
  receiveMovement,
  adjustMovement,
  evaluateGramsSum,
  activeSkipped,
  activeSkippedCount,
  newMovementId,
} from "../lib/domain-inventory.mjs";
import { quoteIsCompleted } from "../lib/shop-model.mjs";

/* ---------- fixtures ---------- */

const FILAMENTS = [
  {
    id: "fA",
    name: "PLA+",
    netGrams: 1000,
    colors: [
      { id: "c1", name: "Black", hex: "#111111" },
      { id: "c2", name: "White", hex: "#FFFFFF" },
      { id: "", name: "No id", hex: "#123456" },
    ],
  },
  { id: "fB", name: "PETG", netGrams: 1000, colors: [] },
];

function product(over) {
  return Object.assign(
    {
      batchQuantity: 1,
      parts: [{ id: "pt1", name: "Case", minutes: 10, materialId: "fA" }],
      materialRequirements: [
        { id: "r1", label: "Case", grams: 30, materialId: "fA", measurementBasis: "per_unit" },
      ],
    },
    over,
  );
}

function piece(over) {
  return Object.assign(
    { key: "k1", qty: 2, partKey: "r1", materialId: "fA", colorId: "c1", hex: "#111111" },
    over,
  );
}

const AT = "2026-12-07T03:00:00.000Z";

function mv(over) {
  return Object.assign(
    {
      id: "mv-1",
      materialId: "fA",
      colorId: "c1",
      materialName: "PLA+",
      colorName: "Black",
      hex: "#111111",
      deltaGrams: 1000,
      kind: "receive",
      role: "kmlabs",
      at: AT,
    },
    over,
  );
}

function inv(movements, skipped) {
  return { warnGrams: 250, movements: movements || [], skipped: skipped || [] };
}

/* Applies what consume/reverse returned the way a union merge would. */
function apply(inventory, out) {
  return {
    warnGrams: inventory.warnGrams,
    movements: inventory.movements.concat(out.movements),
    skipped: inventory.skipped.concat(out.skipped),
  };
}

const CTX = { quoteId: "q1", label: "KM00001 · Jane", role: "kmlabs", at: AT };

function item(over) {
  return Object.assign(
    {
      key: "k1",
      materialId: "fA",
      colorId: "c1",
      materialName: "PLA+",
      colorName: "Black",
      hex: "#111111",
      grams: 60,
    },
    over,
  );
}

/* ---------- stockShortfalls: the warning, never the rule ---------- */

test("stockShortfalls names the colour and both figures when the shelf cannot cover the piece", () => {
  const rows = stockShortfalls([piece()], ["k1"], product(), FILAMENTS, inv([mv({ deltaGrams: 40 })]));
  assert.deepEqual(rows, [
    { materialName: "PLA+", colorName: "Black", needGrams: 60, onHandGrams: 40 },
  ]);
});

test("stockShortfalls is silent when the shelf covers it exactly, and about an untracked colour", () => {
  assert.deepEqual(stockShortfalls([piece()], ["k1"], product(), FILAMENTS, inv([mv({ deltaGrams: 60 })])), []);
  assert.deepEqual(
    stockShortfalls([piece()], ["k1"], product(), FILAMENTS, inv([])),
    [],
    "a colour nobody received is a skip (G2), not a shortage to report",
  );
});

test("stockShortfalls adds up the keys that share a colour", () => {
  const pieces = [piece(), piece({ key: "k2" })];
  const rows = stockShortfalls(pieces, ["k1", "k2"], product(), FILAMENTS, inv([mv({ deltaGrams: 100 })]));
  assert.deepEqual(rows, [
    { materialName: "PLA+", colorName: "Black", needGrams: 120, onHandGrams: 100 },
  ]);
});

/* ---------- onHandGrams / inventoryStatus ---------- */

test("onHandGrams sums one pair and ignores the others", () => {
  const moves = [
    mv({ deltaGrams: 1000 }),
    mv({ id: "mv-2", deltaGrams: -60, kind: "consume" }),
    mv({ id: "mv-3", colorId: "c2", deltaGrams: 500 }),
  ];
  assert.equal(onHandGrams(moves, "fA", "c1"), 940);
  assert.equal(onHandGrams(moves, "fA", "c2"), 500);
  assert.equal(onHandGrams(moves, "fA", "nope"), 0);
  assert.equal(onHandGrams(undefined, "fA", "c1"), 0);
});

test("inventoryStatus: 0 is Out, the threshold is Low, above it is In stock", () => {
  assert.deepEqual(inventoryStatus(0, 250), { label: "Out", tone: "off" });
  assert.deepEqual(inventoryStatus(-40, 250), { label: "Out", tone: "off" });
  assert.deepEqual(inventoryStatus(1, 250), { label: "Low", tone: "mid" });
  assert.deepEqual(inventoryStatus(250, 250), { label: "Low", tone: "mid" });
  assert.deepEqual(inventoryStatus(251, 250), { label: "In stock", tone: "on" });
  /* the threshold moves every row's verdict */
  assert.equal(inventoryStatus(251, 300).label, "Low");
});

/* ---------- matchLibraryColor ---------- */

test("matchLibraryColor: colorId first, then the same spool's hex, else null", () => {
  assert.equal(matchLibraryColor(FILAMENTS, { materialId: "fA", colorId: "c2", hex: "" }).colorName, "White");
  /* a stale hex on the quote does not beat the id (library color was recolored) */
  assert.equal(
    matchLibraryColor(FILAMENTS, { materialId: "fA", colorId: "c1", hex: "#abcdef" }).colorId,
    "c1",
  );
  /* legacy quote: no id, hex differs only by case */
  assert.equal(
    matchLibraryColor(FILAMENTS, { materialId: "fA", colorId: "", hex: "#ffffff" }).colorId,
    "c2",
  );
  /* unknown id falls through to hex */
  assert.equal(
    matchLibraryColor(FILAMENTS, { materialId: "fA", colorId: "gone", hex: "#111111" }).colorId,
    "c1",
  );
  assert.equal(matchLibraryColor(FILAMENTS, { materialId: "fA", colorId: "gone", hex: "#999999" }), null);
  assert.equal(matchLibraryColor(FILAMENTS, { materialId: "fZ", colorId: "c1", hex: "#111111" }), null);
  /* hex must be the same spool's: PETG has no colors */
  assert.equal(matchLibraryColor(FILAMENTS, { materialId: "fB", colorId: "", hex: "#111111" }), null);
  /* a library color with no id can never be tracked */
  assert.equal(matchLibraryColor(FILAMENTS, { materialId: "fA", colorId: "", hex: "#123456" }), null);
  assert.equal(matchLibraryColor(FILAMENTS, null), null);
});

/* ---------- trackedInventoryRows ---------- */

test("trackedInventoryRows: only receive/adjust pairs are rows", () => {
  const rows = trackedInventoryRows(
    inv([
      mv({ id: "m1", colorId: "c1", kind: "receive", deltaGrams: 1000 }),
      /* c2 only ever had a consume: not tracked, no row */
      mv({ id: "m2", colorId: "c2", kind: "consume", deltaGrams: -30, quoteId: "q1", printKey: "x" }),
    ]),
    FILAMENTS,
    250,
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].colorId, "c1");
  assert.equal(rows[0].onHandGrams, 1000);
  assert.equal(rows[0].status, "In stock");
  assert.equal(rows[0].tone, "on");
  assert.equal(rows[0].removedColor, false);
});

test("trackedInventoryRows: a 0 g count tracks the pair (Out)", () => {
  const rows = trackedInventoryRows(
    inv([mv({ id: "m1", kind: "adjust", deltaGrams: 0 })]),
    FILAMENTS,
    250,
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].onHandGrams, 0);
  assert.equal(rows[0].status, "Out");
});

test("trackedInventoryRows: a live rename or recolor shows through", () => {
  const renamed = [
    {
      id: "fA",
      name: "PLA Plus",
      colors: [{ id: "c1", name: "Jet Black", hex: "#000000" }],
    },
  ];
  const [row] = trackedInventoryRows(inv([mv({})]), renamed, 250);
  assert.equal(row.materialName, "PLA Plus");
  assert.equal(row.colorName, "Jet Black");
  assert.equal(row.hex, "#000000");
  assert.equal(row.removedColor, false);
});

test("trackedInventoryRows: a removed color or spool stays, from the newest movement", () => {
  const moves = [
    mv({ id: "m1", colorName: "Old name" }),
    mv({ id: "m2", kind: "adjust", deltaGrams: -100, colorName: "Black", hex: "#111111" }),
  ];
  const noColor = trackedInventoryRows(inv(moves), [{ id: "fA", name: "PLA+", colors: [] }], 250);
  assert.equal(noColor[0].removedColor, true);
  assert.equal(noColor[0].colorName, "Black");
  assert.equal(noColor[0].onHandGrams, 900);
  const noSpool = trackedInventoryRows(inv(moves), [], 250);
  assert.equal(noSpool[0].removedColor, true);
  assert.equal(noSpool[0].materialName, "PLA+");
});

/* ---------- piecesForKeys ---------- */

test("piecesForKeys: per piece grams are multiplied by qty", () => {
  const out = piecesForKeys([piece({ qty: 3 })], ["k1"], product(), FILAMENTS);
  assert.equal(out.items.length, 1);
  assert.equal(out.items[0].grams, 90);
  assert.equal(out.items[0].colorId, "c1");
  assert.equal(out.items[0].materialName, "PLA+");
  assert.deepEqual(out.unmatched, []);
});

test("piecesForKeys: per batch grams are divided by the pieces that came out", () => {
  const p = product({
    batchQuantity: 4,
    successfulQuantity: 2,
    materialRequirements: [
      { id: "r1", label: "Case", grams: 100, materialId: "fA", measurementBasis: "per_batch" },
    ],
  });
  const out = piecesForKeys([piece({ qty: 3 })], ["k1"], p, FILAMENTS);
  /* 100 g slicer total / 2 successful = 50 g a piece, x 3 */
  assert.equal(out.items[0].grams, 150);
});

test("piecesForKeys: rounds the key's sum once, not each piece", () => {
  /* three pieces of 0.4 g: rounding each gives 0, rounding the sum gives 1 */
  const p = product({
    materialRequirements: [{ id: "r1", label: "x", grams: 0.4, materialId: "fA" }],
  });
  const out = piecesForKeys(
    [piece({ qty: 1 }), piece({ qty: 1 }), piece({ qty: 1 })],
    ["k1"],
    p,
    FILAMENTS,
  );
  assert.equal(out.items[0].grams, 1);
});

test("piecesForKeys: duplicate keys sum, a repeated wanted key is read once", () => {
  const out = piecesForKeys([piece({ qty: 1 }), piece({ qty: 2 })], ["k1", "k1"], product(), FILAMENTS);
  assert.equal(out.items.length, 1);
  assert.equal(out.items[0].grams, 90);
});

test("piecesForKeys: a key that rounds to 0 g is reported, not deducted", () => {
  const p = product({
    materialRequirements: [{ id: "r1", label: "x", grams: 0.2, materialId: "fA" }],
  });
  const out = piecesForKeys([piece({ qty: 1 })], ["k1"], p, FILAMENTS);
  assert.deepEqual(out.items, []);
  assert.deepEqual(out.zero, ["k1"]);
  assert.deepEqual(out.unmatched, []);
});

test("piecesForKeys: only the wanted keys are returned", () => {
  const out = piecesForKeys(
    [piece({ key: "k1" }), piece({ key: "k2", colorId: "c2", hex: "#FFFFFF" })],
    ["k2"],
    product(),
    FILAMENTS,
  );
  assert.deepEqual(out.items.map((i) => i.key), ["k2"]);
  assert.equal(out.items[0].colorName, "White");
});

test("piecesForKeys: what cannot be deducted is unmatched with a reason", () => {
  const reasons = (pieces, keys, prod) =>
    piecesForKeys(pieces, keys, prod, FILAMENTS).unmatched.map((u) => u.reason);
  assert.deepEqual(reasons([piece()], ["k1"], null), ["no product"]);
  assert.deepEqual(reasons([], ["k1"], product()), ["no piece"]);
  assert.deepEqual(reasons([piece({ qty: 0 })], ["k1"], product()), ["no piece"]);
  assert.deepEqual(reasons([piece({ partKey: "zzz" })], ["k1"], product()), ["no requirement"]);
  assert.deepEqual(reasons([piece({ partKey: "" })], ["k1"], product()), ["no requirement"]);
  /* no color picked on a pre-guard quote */
  assert.deepEqual(reasons([piece({ colorId: "", hex: "" })], ["k1"], product()), ["no color"]);
  /* library color deleted */
  assert.deepEqual(reasons([piece({ colorId: "gone", hex: "#999999" })], ["k1"], product()), ["no color"]);
});

test("piecesForKeys: one piece with no requirement spoils the whole key", () => {
  const out = piecesForKeys([piece({ qty: 1 }), piece({ partKey: "zzz" })], ["k1"], product(), FILAMENTS);
  assert.deepEqual(out.items, []);
  assert.equal(out.unmatched.length, 1);
});

test("piecesForKeys: an older quote matches by hex when it has no colorId", () => {
  const out = piecesForKeys([piece({ colorId: "", hex: "#ffffff" })], ["k1"], product(), FILAMENTS);
  assert.equal(out.items[0].colorId, "c2");
});

test("piecesForKeys: a product with no explicit requirements uses its print rows", () => {
  const legacy = {
    batchQuantity: 1,
    parts: [{ id: "pt1", name: "Case", grams: 25, minutes: 5, materialId: "fA" }],
  };
  /* materialRequirementsFor turns the print row into a requirement with id pt1 */
  const out = piecesForKeys([piece({ partKey: "pt1", qty: 2 })], ["k1"], legacy, FILAMENTS);
  assert.equal(out.items[0].grams, 50);
});

/* ---------- consume / reverse ---------- */

const RECEIVED = inv([mv({ id: "r-1", deltaGrams: 1000 })]);

test("consumeMovements: a tracked color takes its grams with a deterministic id", () => {
  const out = consumeMovements(RECEIVED, Object.assign({ items: [item()], unmatched: [] }, CTX));
  assert.equal(out.movements.length, 1);
  const m = out.movements[0];
  assert.equal(m.id, "consume:q1:k1:0");
  assert.equal(m.kind, "consume");
  assert.equal(m.deltaGrams, -60);
  assert.equal(m.quoteId, "q1");
  assert.equal(m.printKey, "k1");
  assert.equal(m.label, "KM00001 · Jane");
  assert.equal(m.materialName, "PLA+");
  assert.equal(m.colorName, "Black");
  assert.deepEqual(out.skipped, []);
});

test("consumeMovements: an untracked color is a skip, never a guess", () => {
  const empty = inv([]);
  const out = consumeMovements(empty, Object.assign({ items: [item()], unmatched: [] }, CTX));
  assert.deepEqual(out.movements, []);
  assert.deepEqual(out.skipped, ["skip:q1:k1:0"]);
});

test("consumeMovements: unmatched keys become skips too", () => {
  const out = consumeMovements(
    RECEIVED,
    Object.assign({ items: [], unmatched: [{ key: "kx", reason: "no color" }] }, CTX),
  );
  assert.deepEqual(out.skipped, ["skip:q1:kx:0"]);
});

test("consumeMovements is idempotent: a key with an active consume writes nothing", () => {
  const ctx = Object.assign({ items: [item()], unmatched: [] }, CTX);
  const first = consumeMovements(RECEIVED, ctx);
  const after = apply(RECEIVED, first);
  const again = consumeMovements(after, ctx);
  assert.deepEqual(again, { movements: [], skipped: [] });
  assert.equal(onHandGrams(after.movements, "fA", "c1"), 940);
});

test("tick, untick, re-tick: the next consume takes the next slot", () => {
  const ctx = Object.assign({ items: [item()], unmatched: [] }, CTX);
  let state = apply(RECEIVED, consumeMovements(RECEIVED, ctx));
  const back = reverseMovements(state, Object.assign({ keys: ["k1"] }, CTX));
  assert.equal(back.movements[0].id, "reverse:q1:k1:0");
  assert.equal(back.movements[0].deltaGrams, 60);
  state = apply(state, back);
  assert.equal(onHandGrams(state.movements, "fA", "c1"), 1000);
  const second = consumeMovements(state, ctx);
  assert.equal(second.movements[0].id, "consume:q1:k1:1");
  state = apply(state, second);
  assert.equal(onHandGrams(state.movements, "fA", "c1"), 940);
  const backAgain = reverseMovements(state, Object.assign({ keys: ["k1"] }, CTX));
  assert.equal(backAgain.movements[0].id, "reverse:q1:k1:1");
});

test("reverseMovements is idempotent and a second untick writes nothing", () => {
  const ctx = Object.assign({ items: [item()], unmatched: [] }, CTX);
  let state = apply(RECEIVED, consumeMovements(RECEIVED, ctx));
  state = apply(state, reverseMovements(state, Object.assign({ keys: ["k1"] }, CTX)));
  assert.deepEqual(reverseMovements(state, Object.assign({ keys: ["k1"] }, CTX)), {
    movements: [],
    skipped: [],
  });
});

test("G6: unticking work that was never deducted writes nothing and invents no stock", () => {
  const out = reverseMovements(RECEIVED, Object.assign({ keys: ["k1"] }, CTX));
  assert.deepEqual(out, { movements: [], skipped: [] });
});

test("G1: a product edited after the tick still gives back exactly what was taken", () => {
  const ctx = Object.assign({ items: [item({ grams: 45 })], unmatched: [] }, CTX);
  const state = apply(RECEIVED, consumeMovements(RECEIVED, ctx));
  /* the product now says something else; reverse takes no figure from it */
  const back = reverseMovements(state, Object.assign({ keys: ["k1"] }, CTX));
  assert.equal(back.movements[0].deltaGrams, 45);
  assert.equal(back.movements[0].materialId, "fA");
  assert.equal(back.movements[0].colorId, "c1");
});

test("stale tab: erased tick, re-tick deducts once, untick restores once", () => {
  const ctx = Object.assign({ items: [item()], unmatched: [] }, CTX);
  const ticked = apply(RECEIVED, consumeMovements(RECEIVED, ctx));
  /* if a tick is ever erased without its reverse (the 409 merge now pairs the two,
     see tests/inventory-409.test.mjs), the consume is still in the ledger. The
     next tick must not take the weight again. */
  const retick = consumeMovements(ticked, ctx);
  assert.deepEqual(retick, { movements: [], skipped: [] });
  const state = apply(ticked, retick);
  assert.equal(onHandGrams(state.movements, "fA", "c1"), 940);
  const back = reverseMovements(state, Object.assign({ keys: ["k1"] }, CTX));
  assert.equal(onHandGrams(apply(state, back).movements, "fA", "c1"), 1000);
});

test("two keys on one quote are independent", () => {
  const ctx = Object.assign(
    { items: [item({ key: "ka", grams: 10 }), item({ key: "kb", grams: 20 })], unmatched: [] },
    CTX,
  );
  const out = consumeMovements(RECEIVED, ctx);
  assert.deepEqual(out.movements.map((m) => m.id), ["consume:q1:ka:0", "consume:q1:kb:0"]);
  const state = apply(RECEIVED, out);
  const back = reverseMovements(state, Object.assign({ keys: ["kb"] }, CTX));
  assert.deepEqual(back.movements.map((m) => m.id), ["reverse:q1:kb:0"]);
});

test("a skipped key: untick clears it, an active skip is not re-skipped, count follows", () => {
  const empty = inv([]);
  const ctx = Object.assign({ items: [item()], unmatched: [] }, CTX);
  let state = apply(empty, consumeMovements(empty, ctx));
  assert.deepEqual(state.skipped, ["skip:q1:k1:0"]);
  assert.equal(activeSkippedCount(state.skipped), 1);
  /* ticking again while the skip is active adds nothing */
  assert.deepEqual(consumeMovements(state, ctx), { movements: [], skipped: [] });
  const back = reverseMovements(state, Object.assign({ keys: ["k1"] }, CTX));
  assert.deepEqual(back.skipped, ["unskip:q1:k1:0"]);
  state = apply(state, back);
  assert.equal(activeSkippedCount(state.skipped), 0);
  /* the next tick is a fresh skip with the next number */
  assert.deepEqual(consumeMovements(state, ctx).skipped, ["skip:q1:k1:1"]);
});

test("a key containing ':' and digits is not confused with a shorter key", () => {
  const empty = inv([], ["skip:q1:a:0"]);
  const out = consumeMovements(empty, Object.assign({ items: [], unmatched: [{ key: "a:0" }] }, CTX));
  assert.deepEqual(out.skipped, ["skip:q1:a:0:0"]);
  assert.equal(activeSkippedCount(["skip:q1:a:0", "skip:q1:a:0:0", "unskip:q1:a:0:0"]), 1);
  assert.deepEqual(
    activeSkipped(["skip:q1:a:0", "skip:q1:a:0:0", "unskip:q1:a:0:0"]).map((r) => [r.base, r.count]),
    [["q1:a", 1]],
    "the two keys are counted apart, and the cancelled one is not listed",
  );
});

/* ---------- dismiss / deduct skipped (Inventory resolve) ---------- */

test("dismissSkipped: clears an active skip without a movement", () => {
  const state = inv([], ["skip:q1:k1:0"]);
  const out = dismissSkipped(state, { quoteId: "q1", printKey: "k1" });
  assert.deepEqual(out.movements, []);
  assert.deepEqual(out.skipped, ["unskip:q1:k1:0"]);
  assert.equal(activeSkippedCount(apply(state, out).skipped), 0);
});

test("dismissSkipped: no-op when nothing is active", () => {
  assert.deepEqual(dismissSkipped(inv([]), { quoteId: "q1", printKey: "k1" }), {
    movements: [],
    skipped: [],
  });
  assert.deepEqual(
    dismissSkipped(inv([], ["skip:q1:k1:0", "unskip:q1:k1:0"]), { quoteId: "q1", printKey: "k1" }),
    { movements: [], skipped: [] },
  );
});

test("dismissSkipped: clears every active slot on a count>1 row", () => {
  const state = inv([], ["skip:q1:k1:0", "skip:q1:k1:1"]);
  const out = dismissSkipped(state, { quoteId: "q1", printKey: "k1" });
  assert.deepEqual(out.skipped, ["unskip:q1:k1:1", "unskip:q1:k1:0"]);
  assert.equal(activeSkippedCount(apply(state, out).skipped), 0);
});

test("consumeMovements still refuses an active skip (deduct is the path past that)", () => {
  const state = apply(RECEIVED, { movements: [], skipped: ["skip:q1:k1:0"] });
  const again = consumeMovements(state, Object.assign({ items: [item()], unmatched: [] }, CTX));
  assert.deepEqual(again, { movements: [], skipped: [] });
});

test("deductSkipped: consume + unskip when the colour is now tracked", () => {
  const state = apply(RECEIVED, { movements: [], skipped: ["skip:q1:k1:0"] });
  const out = deductSkipped(state, Object.assign({ item: item({ grams: 60 }) }, CTX));
  assert.equal(out.movements.length, 1);
  assert.equal(out.movements[0].id, "consume:q1:k1:0");
  assert.equal(out.movements[0].deltaGrams, -60);
  assert.deepEqual(out.skipped, ["unskip:q1:k1:0"]);
  const after = apply(state, out);
  assert.equal(activeSkippedCount(after.skipped), 0);
  assert.equal(onHandGrams(after.movements, "fA", "c1"), 940);
});

test("deductSkipped: refuses untracked, no skip, bad grams, or an active consume", () => {
  const skipped = inv([], ["skip:q1:k1:0"]);
  assert.deepEqual(
    deductSkipped(skipped, Object.assign({ item: item({ grams: 60 }) }, CTX)),
    { movements: [], skipped: [] },
    "untracked colour",
  );
  assert.deepEqual(
    deductSkipped(RECEIVED, Object.assign({ item: item({ grams: 60 }) }, CTX)),
    { movements: [], skipped: [] },
    "no active skip",
  );
  const withSkip = apply(RECEIVED, { movements: [], skipped: ["skip:q1:k1:0"] });
  assert.deepEqual(
    deductSkipped(withSkip, Object.assign({ item: item({ grams: 0 }) }, CTX)),
    { movements: [], skipped: [] },
  );
  const consumed = apply(RECEIVED, consumeMovements(RECEIVED, Object.assign({ items: [item()], unmatched: [] }, CTX)));
  const both = apply(consumed, { movements: [], skipped: ["skip:q1:k1:0"] });
  assert.deepEqual(
    deductSkipped(both, Object.assign({ item: item({ grams: 60 }) }, CTX)),
    { movements: [], skipped: [] },
    "active consume wins",
  );
});

/* ---------- receive / adjust ---------- */

test("receiveMovement: a library color and whole grams only", () => {
  const m = receiveMovement({
    materialId: "fA", colorId: "c1", grams: 1000, filaments: FILAMENTS, role: "eddyb", at: AT, id: "mv-x",
  });
  assert.equal(m.id, "mv-x");
  assert.equal(m.kind, "receive");
  assert.equal(m.deltaGrams, 1000);
  assert.equal(m.role, "eddyb");
  assert.equal(m.materialName, "PLA+");
  assert.equal(m.colorName, "Black");
  assert.equal(m.hex, "#111111");
  const base = { materialId: "fA", colorId: "c1", filaments: FILAMENTS, role: "kmlabs", at: AT };
  assert.equal(receiveMovement({ ...base, grams: 0 }), null);
  assert.equal(receiveMovement({ ...base, grams: 12.5 }), null);
  assert.equal(receiveMovement({ ...base, grams: -5 }), null);
  assert.equal(receiveMovement({ ...base, grams: "100" }), null);
  assert.equal(receiveMovement({ ...base, colorId: "gone", grams: 100 }), null);
  /* a hex match is not enough: Receive names the color it was given */
  assert.equal(receiveMovement({ ...base, colorId: "", grams: 100 }), null);
  assert.match(receiveMovement({ ...base, grams: 100 }).id, /^mv-[0-9a-f]{12}$/);
});

test("adjustMovement records the signed difference from what the ledger says", () => {
  const state = inv([mv({ deltaGrams: 1000 }), mv({ id: "c", kind: "consume", deltaGrams: -120 })]);
  const m = adjustMovement({
    inventory: state, materialId: "fA", colorId: "c1", nextGrams: 700, filaments: FILAMENTS,
    role: "kmlabs", at: AT, id: "mv-adj",
  });
  assert.equal(m.kind, "adjust");
  assert.equal(m.deltaGrams, -180);
  assert.equal(m.id, "mv-adj");
  const up = adjustMovement({
    inventory: state, materialId: "fA", colorId: "c1", nextGrams: 880, filaments: FILAMENTS, role: "kmlabs", at: AT,
  });
  assert.equal(up.deltaGrams, 0);
  assert.equal(up.kind, "adjust");
});

test("adjustMovement: whole grams from 0 up, and the pair must be known", () => {
  const base = { inventory: inv([mv({})]), materialId: "fA", colorId: "c1", filaments: FILAMENTS, role: "kmlabs", at: AT };
  assert.equal(adjustMovement({ ...base, nextGrams: 0 }).deltaGrams, -1000);
  assert.equal(adjustMovement({ ...base, nextGrams: -1 }), null);
  assert.equal(adjustMovement({ ...base, nextGrams: 5.5 }), null);
  assert.equal(adjustMovement({ ...base, nextGrams: "5" }), null);
  assert.equal(adjustMovement({ ...base, colorId: "ghost", nextGrams: 5 }), null);
  /* a removed library color that the ledger still holds can be counted */
  const removed = adjustMovement({ ...base, filaments: [], nextGrams: 400 });
  assert.equal(removed.deltaGrams, -600);
  assert.equal(removed.colorName, "Black");
});

test("evaluateGramsSum: digits joined by + and - only, evaluated left to right", () => {
  assert.equal(evaluateGramsSum("500-25"), 475);
  assert.equal(evaluateGramsSum("1+1+1-2"), 1);
  assert.equal(evaluateGramsSum("880"), 880, "a plain number is a sum of one term");
  assert.equal(evaluateGramsSum(" 900 - 20 "), 880, "spaces around the operators are fine");
  assert.equal(evaluateGramsSum("5-10+20"), 15, "an intermediate negative is fine, only the result counts");
  assert.equal(evaluateGramsSum("5-10"), -5, "a negative result is reported; the caller refuses it");
  assert.equal(evaluateGramsSum("0"), 0);
});

test("evaluateGramsSum: anything else is null, never a guess", () => {
  for (const bad of [
    "", "   ", "+", "-", "+5", "-5", "5+", "5-", "5++5", "5--5", "5+-5",
    "1.5", "1.5+1", "1,000", "1e3", "5*2", "5/2", "(5)", "5 5", "5 +", "abc", "5+a",
  ]) {
    assert.equal(evaluateGramsSum(bad), null, JSON.stringify(bad));
  }
  assert.equal(evaluateGramsSum(null), null);
  assert.equal(evaluateGramsSum(undefined), null);
  assert.equal(evaluateGramsSum(880), 880, "a number that was already a number still works");
  assert.equal(evaluateGramsSum("99999999999"), null, "a term past a billion grams is refused");
});

test("newMovementId looks like mv- plus twelve hex characters and varies", () => {
  const a = newMovementId();
  assert.match(a, /^mv-[0-9a-f]{12}$/);
  assert.notEqual(a, newMovementId());
});

/* ---------- shop-model ---------- */

test("quoteIsCompleted: sent, paid and delivered together", () => {
  assert.equal(
    quoteIsCompleted({ orderStatus: "Quote Sent", payStatus: "Fully Paid", deliveryStatus: "Delivered" }),
    true,
  );
  assert.equal(
    quoteIsCompleted({ orderStatus: "Quote Sent", payStatus: "Fully Paid", deliveryStatus: "Pending" }),
    false,
  );
  assert.equal(quoteIsCompleted(null), false);
});
