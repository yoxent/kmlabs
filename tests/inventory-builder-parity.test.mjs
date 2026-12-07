/* Three copies of the piece builder exist and cannot be merged without reshaping
   the blob (docs/superpowers/specs/2026-12-06-inventory-design.md section 2):
   - view-production.mjs `lineColorPieces` (the Production board; Inventory's
     `stockPiecesForLine` wraps it) - the keys a tick arrives with;
   - the blob's `lineColorPieces` / `piecePrintKey` - the keys `Done` and the
     Quotation save tick with (`quotePrintKeys`);
   - view-calendar.mjs `piecePrintKey` - key only.
   If the blob's keys ever differ from the board's, a `Done` deduction finds no
   pieces and the stock silently stays put. So this runs the blob's own source,
   cut out of webapp/index.html, against the board's builder on every quote in the
   shop copy and on synthetic lines.

   The second half is the reconcile the plan moved here from Task 1: for every
   real line, the grams `piecesForKeys` hands out for all of the line's keys must
   equal the line's requirement grams x qty, or the deduction is wrong by a
   multiple. It counts what it finds so the figure in the spec is a measurement.
   The copy is gitignored; without it the copy-backed tests skip and say so. */

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import {
  alignLineColorParts,
  filamentsFromInputs,
  lineProductionMinutes,
  materialRequirementsFor,
  measurementBasis,
  num,
  productionPieceShare,
  scaledAssemblyTime,
  scaledPrintTime,
} from "../lib/shop-model.mjs";
import { colorwaySetsFor, findColorwayColor, lineColorFor } from "../lib/domain-colorways.mjs";
import { findCatalogProduct } from "../lib/domain-products.mjs";
import { stockPiecesForLine } from "../lib/view-production.mjs";
import { piecesForKeys } from "../lib/domain-inventory.mjs";
import { ledgerDisagreements } from "../lib/domain-production-prints.mjs";

const COPY = "test-data/shop-copy.json";
const haveCopy = existsSync(COPY);
const SEP = "\u001f";

/* ---------- cutting the blob's functions out of webapp/index.html ---------- */

const blobSource = await readFile("webapp/index.html", "utf8");

/* The text of `function name(...) { ... }`, by matching braces. The functions cut
   here hold no braces inside string or regex literals, which the assertion below
   would catch as an unbalanced body. */
function cutFunction(source, name) {
  const at = source.indexOf("function " + name + "(");
  assert.ok(at >= 0, "blob has no function " + name);
  const open = source.indexOf("{", source.indexOf(")", at));
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === "{") depth += 1;
    if (source[i] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(at, i + 1);
    }
  }
  throw new Error("unbalanced braces in " + name);
}

const BLOB_NAMES = [
  "lineColorParts",
  "linePrintShown",
  "lineTextOnPart",
  "lineMaterialShares",
  "lineColorPieces",
  "piecePrintKey",
  "linePrintKeys",
];

/* The blob's builder wired to the same helpers the blob imports, over one shop. */
function blobBuilder(products, filaments, source = blobSource) {
  const findProduct = (id) => findCatalogProduct(products, id);
  const findFilament = (id) => filaments.find((f) => f && f.id === id) || null;
  const body = BLOB_NAMES.map((n) => cutFunction(source, n)).join("\n");
  const make = new Function(
    "findProduct",
    "findFilament",
    "materialRequirementsFor",
    "alignLineColorParts",
    "lineProductionMinutes",
    "productionPieceShare",
    "scaledPrintTime",
    "scaledAssemblyTime",
    "num",
    "colorwaySetsFor",
    "findColorwayColor",
    "lineColorFor",
    body + "\nreturn { lineColorPieces, piecePrintKey, linePrintKeys };",
  );
  return make(
    findProduct,
    findFilament,
    materialRequirementsFor,
    alignLineColorParts,
    lineProductionMinutes,
    productionPieceShare,
    scaledPrintTime,
    scaledAssemblyTime,
    num,
    colorwaySetsFor,
    findColorwayColor,
    lineColorFor,
  );
}

/* The board's builder, the way productionView is handed it in the blob. */
function boardPieces(line, products, filaments, blob) {
  const findProduct = (id) => findCatalogProduct(products, id);
  const findFilament = (id) => filaments.find((f) => f && f.id === id) || null;
  // `lineColorParts` is the blob's own function, exactly what the blob passes in.
  return stockPiecesForLine(line, blob.lineColorParts, findProduct, findFilament);
}

function keySetOf(pieces, keyOf) {
  const seen = new Set();
  pieces.forEach((p) => {
    if (p.qty) seen.add(keyOf(p));
  });
  return [...seen].sort();
}

function assertParity(line, products, filaments, label) {
  const blob = blobBuilder(products, filaments);
  // the blob exposes lineColorParts only inside; rebuild it the same way for the board
  const parts = new Function(
    "findProduct",
    "materialRequirementsFor",
    "alignLineColorParts",
    cutFunction(blobSource, "lineColorParts") + "\nreturn lineColorParts;",
  )((id) => findCatalogProduct(products, id), materialRequirementsFor, alignLineColorParts);
  const findProduct = (id) => findCatalogProduct(products, id);
  const findFilament = (id) => filaments.find((f) => f && f.id === id) || null;
  const board = stockPiecesForLine(line, parts, findProduct, findFilament);
  const blobPieces = blob.lineColorPieces(line);

  assert.deepEqual(
    keySetOf(board, (p) => p.key),
    keySetOf(blobPieces, blob.piecePrintKey),
    label + ": the board and the blob must tick the same keys",
  );
  assert.equal(board.length, blobPieces.length, label + ": same piece count");
  board.forEach((p, i) => {
    assert.equal(p.key, blob.piecePrintKey(blobPieces[i]), label + ": piece " + i + " key");
    assert.equal(p.qty, blobPieces[i].qty, label + ": piece " + i + " qty");
  });
  return board;
}

/* ---------- synthetic fixtures ---------- */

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
  { id: "fB", name: "PETG", netGrams: 1000, colors: [{ id: "c9", name: "Red", hex: "#ff0000" }] },
];

const ONE_PART = {
  id: "p-one",
  name: "Mug",
  batchQuantity: 1,
  parts: [{ id: "pt1", name: "Body", minutes: 10, materialId: "fA" }],
  materialRequirements: [{ id: "r1", label: "Body", grams: 30, materialId: "fA", measurementBasis: "per_unit" }],
};
const TWO_PART = {
  id: "p-two",
  name: "Box",
  batchQuantity: 1,
  parts: [
    { id: "pt1", name: "Case", minutes: 10, materialId: "fA" },
    { id: "pt2", name: "Text", minutes: 5, materialId: "fB" },
  ],
  materialRequirements: [
    { id: "r1", label: "Case", grams: 30, materialId: "fA", measurementBasis: "per_unit" },
    { id: "r2", label: "Text", grams: 8, materialId: "fB", measurementBasis: "per_unit" },
  ],
};
const PRODUCTS = [ONE_PART, TWO_PART];

const color = (part, colorId, name, hex) => ({ part, colorId, name, hex });

const FIXTURES = {
  "one part, one color": {
    id: "l1",
    qty: 3,
    productId: "p-one",
    colors: [color("r1", "c1", "Black", "#111111")],
  },
  "one part, no color picked": { id: "l2", qty: 2, productId: "p-one", colors: [] },
  "two parts, one synthetic set": {
    id: "l3",
    qty: 2,
    productId: "p-two",
    colors: [color("r1", "c1", "Black", "#111111"), color("r2", "c9", "Red", "#ff0000")],
  },
  "two parts, two stored sets": {
    id: "l4",
    qty: 5,
    productId: "p-two",
    colorways: [
      { id: "w1", qty: 3, colors: [color("r1", "c1", "Black", "#111111"), color("r2", "c9", "Red", "#ff0000")] },
      { id: "w2", qty: 2, colors: [color("r1", "c2", "White", "#FFFFFF"), color("r2", "c9", "Red", "#ff0000")] },
    ],
  },
  "print text on the text part": {
    id: "l5",
    qty: 2,
    productId: "p-two",
    printText: "Hello",
    colors: [color("r1", "c1", "Black", "#111111"), color("r2", "c9", "Red", "#ff0000")],
  },
  "print text on a one-part line": {
    id: "l6",
    qty: 1,
    productId: "p-one",
    printTexts: [{ text: "A" }, { text: "B" }],
    colors: [color("r1", "c2", "White", "#FFFFFF")],
  },
  "deleted product": { id: "l7", qty: 4, productId: "gone", materialIds: ["fA"] },
  "deleted product, no memory": { id: "l8", qty: 1, productId: "gone" },
  "custom line": { id: "l9", qty: 1, productId: "" },
};

for (const [label, line] of Object.entries(FIXTURES)) {
  test("parity: " + label, () => {
    assertParity(line, PRODUCTS, FILAMENTS, label);
  });
}

test("parity: the fixtures cover the shapes that matter", () => {
  const kinds = Object.keys(FIXTURES);
  for (const need of ["one part", "two stored sets", "print text", "deleted product", "custom line"]) {
    assert.ok(kinds.some((k) => k.includes(need)), "a fixture for " + need);
  }
  // and a multi-set line really does produce more than one way
  const pieces = assertParity(FIXTURES["two parts, two stored sets"], PRODUCTS, FILAMENTS, "sets");
  assert.equal(new Set(pieces.map((p) => p.wayId)).size, 2);
});

test("parity: all three piecePrintKey bodies are the same text", async () => {
  const body = (source) =>
    cutFunction(source, "piecePrintKey")
      .replace(/\s+/g, "")
      .replace(/,\]/g, "]")
      .replace(/function piecePrintKey/, "functionpiecePrintKey");
  const board = await readFile("lib/view-production.mjs", "utf8");
  const calendar = await readFile("lib/view-calendar.mjs", "utf8");
  const reference = body(blobSource);
  assert.equal(body(board), reference, "view-production's piecePrintKey drifted from the blob's");
  assert.equal(body(calendar), reference, "view-calendar's piecePrintKey drifted from the blob's");
});

/* ---------- the shop copy ---------- */

function loadCopy() {
  const raw = JSON.parse(readFileSyncUtf8(COPY));
  const state = raw.payload || raw;
  const filaments = filamentsFromInputs(state.inputs || {});
  return {
    quotes: state.quotes || [],
    products: state.products || [],
    filaments,
    inventory: state.inventory || { warnGrams: 250, movements: [], skipped: [] },
  };
}
import { readFileSync } from "node:fs";
function readFileSyncUtf8(path) {
  return readFileSync(path, "utf8");
}

test(
  "parity over the shop copy: every line's board keys equal the blob's keys",
  { skip: haveCopy ? false : "test-data/shop-copy.json is absent (gitignored); run npm run db:copy" },
  () => {
    const { quotes, products, filaments } = loadCopy();
    let lines = 0;
    let pieces = 0;
    quotes.forEach((q) => {
      (q.lines || []).forEach((line) => {
        pieces += assertParity(line, products, filaments, (q.number || q.id) + "/" + (line.name || line.id)).length;
        lines += 1;
      });
    });
    assert.ok(lines > 0, "the copy has lines");
    console.log("parity over copy: " + quotes.length + " quotes, " + lines + " lines, " + pieces + " pieces");
  },
);

test(
  "reconcile over the shop copy: the grams handed out per line equal requirement grams x qty",
  { skip: haveCopy ? false : "test-data/shop-copy.json is absent (gitignored); run npm run db:copy" },
  () => {
    const { quotes, products, filaments } = loadCopy();
    const blob = blobBuilder(products, filaments);
    const parts = new Function(
      "findProduct",
      "materialRequirementsFor",
      "alignLineColorParts",
      cutFunction(blobSource, "lineColorParts") + "\nreturn lineColorParts;",
    )((id) => findCatalogProduct(products, id), materialRequirementsFor, alignLineColorParts);
    const findProduct = (id) => findCatalogProduct(products, id);
    const findFilament = (id) => filaments.find((f) => f && f.id === id) || null;

    let real = 0;
    let onCatalog = 0;
    let deleted = 0;
    let tests = 0;
    let resolvedLines = 0;
    let skippedLines = 0;
    const mismatches = [];
    quotes.forEach((q) => {
      if (q.isTest === true) {
        tests += 1;
        return;
      }
      real += 1;
      (q.lines || []).forEach((line) => {
        const product = line.productId ? findProduct(line.productId) : null;
        if (!product) {
          deleted += 1;
          return;
        }
        onCatalog += 1;
        const pieces = stockPiecesForLine(line, parts, findProduct, findFilament);
        const keys = [...new Set(pieces.filter((p) => p.qty > 0).map((p) => p.key))];
        const found = piecesForKeys(pieces, keys, product, filaments);
        if (found.unmatched.length || found.zero.length) {
          // some piece has no tracked library color: a visible skip, not a number
          skippedLines += 1;
          return;
        }
        resolvedLines += 1;
        const handedOut = found.items.reduce((s, it) => s + it.grams, 0);
        // Independent recount: every requirement's grams per finished piece, times
        // the line's quantity. Rounding happens once per print key, so each key may
        // be half a gram off.
        const share = productionPieceShare(product);
        const exact = materialRequirementsFor(product).reduce((sum, req) => {
          const g = Math.max(0, Number(req.grams) || 0);
          return sum + (measurementBasis(req) === "per_batch" && share > 0 ? g / share : g) * line.qty;
        }, 0);
        if (Math.abs(handedOut - exact) > 0.5 * keys.length + 1e-9) {
          mismatches.push((q.number || q.id) + "/" + (line.name || line.id) + ": " + handedOut + " g vs " + exact + " g");
        }
      });
    });
    void blob;
    console.log(
      "reconcile over copy: " + real + " real quotes, " + onCatalog + " catalog lines (" + resolvedLines +
        " fully resolved, " + skippedLines + " with a skipped piece), " + deleted +
        " deleted-product lines, " + tests + " test quote(s)",
    );
    assert.ok(resolvedLines > 0, "at least one real line resolves end to end, or this proves nothing");
    assert.deepEqual(mismatches, [], "grams handed out must equal the independent recount");
    assert.ok(onCatalog > 0, "the copy has catalog lines to reconcile");
  },
);

/* ---------- the ledger audit ----------
   `ledgerDisagreements` is the read-only cross-check for the paths no save gate
   covers (the public order form, an old blob, a save path added later). These run it
   on synthetic states where each outcome is known, then over the copy: a sweep whose
   reach grows with real use, with a control that proves it can still fail. */

const AUDIT_A = ["line1", "way1", "Case", "#111111", "Black", "fA", ""].join(SEP);
const AUDIT_B = ["line1", "way1", "Lid", "#111111", "Black", "fA", ""].join(SEP);

function ledgerMove(id, kind, quoteId, printKey, deltaGrams) {
  return {
    id,
    kind,
    quoteId,
    printKey,
    materialId: "fA",
    colorId: "c1",
    materialName: "PLA+",
    colorName: "Black",
    hex: "#111111",
    deltaGrams,
    role: "kmlabs",
    at: "2026-12-07T01:00:00.000Z",
  };
}

const consumeOf = (quoteId, key, grams = -30) =>
  ledgerMove("consume:" + quoteId + ":" + key + ":0", "consume", quoteId, key, grams);
const reverseOf = (quoteId, key, grams = 30) =>
  ledgerMove("reverse:" + quoteId + ":" + key + ":0", "reverse", quoteId, key, grams);
const inventoryOf = (moves, skipped) => ({ warnGrams: 250, movements: moves || [], skipped: skipped || [] });
const auditQuote = (id, prints, printsAt) => ({
  id,
  number: id,
  buyer: "Ana",
  lines: [],
  completedPrints: prints || [],
  printsAt: printsAt || {},
});
const STAMP = "2026-12-07T01:00:00.000Z";

test("ledger audit: a tick and its consume agree", () => {
  const audit = ledgerDisagreements(
    [auditQuote("q1", [AUDIT_A], { [AUDIT_A]: STAMP })],
    inventoryOf([consumeOf("q1", AUDIT_A)]),
  );
  assert.deepEqual(audit, {
    consumedWithoutTick: [],
    reversedWithoutConsume: [],
    tickedWithoutConsume: [],
    unstamped: 0,
  });
});

test("ledger audit: a stamped tick with no consume is the mirror fault", () => {
  const audit = ledgerDisagreements([auditQuote("q1", [AUDIT_A], { [AUDIT_A]: STAMP })], inventoryOf([]));
  assert.deepEqual(
    audit.tickedWithoutConsume.map((r) => [r.quoteId, r.printKey, r.number, r.at]),
    [["q1", AUDIT_A, "q1", STAMP]],
    "a piece finished while its grams stayed on the shelf, dated by its own stamp",
  );
  assert.equal(audit.unstamped, 0);
});

test("ledger audit: a tick with no stamp is counted as pre-feature, not flagged", () => {
  const audit = ledgerDisagreements([auditQuote("q1", [AUDIT_A, AUDIT_B])], inventoryOf([]));
  assert.deepEqual(audit.tickedWithoutConsume, [], "a tick with no time of its own is not evidence");
  assert.equal(audit.unstamped, 2, "both are counted, so the silence is visible rather than assumed");
});

test("ledger audit: a skipped stamped tick is the one explained silence", () => {
  const audit = ledgerDisagreements(
    [auditQuote("q1", [AUDIT_A], { [AUDIT_A]: STAMP })],
    inventoryOf([], ["skip:q1:" + AUDIT_A + ":0"]),
  );
  assert.deepEqual(audit.tickedWithoutConsume, [], "a skipped piece could not be deducted on purpose");
  assert.equal(audit.unstamped, 0);

  /* The skip is undone: the same ticked, stamped key is a fault again. */
  const unskipped = ledgerDisagreements(
    [auditQuote("q1", [AUDIT_A], { [AUDIT_A]: STAMP })],
    inventoryOf([], ["skip:q1:" + AUDIT_A + ":0", "unskip:q1:" + AUDIT_A + ":0"]),
  );
  assert.equal(unskipped.tickedWithoutConsume.length, 1);
});

test("ledger audit: a consume the record does not tick is a fault", () => {
  const live = ledgerDisagreements([auditQuote("q1", [])], inventoryOf([consumeOf("q1", AUDIT_A)]));
  assert.deepEqual(
    live.consumedWithoutTick.map((r) => [r.quoteId, r.printKey, r.number]),
    [["q1", AUDIT_A, "q1"]],
    "weight taken with nothing on the record to explain it",
  );
  assert.deepEqual(live.reversedWithoutConsume, []);
});

test("ledger audit: a reverse with no consume is a fault, and a matched pair nets away", () => {
  const orphan = ledgerDisagreements([auditQuote("q1", [])], inventoryOf([reverseOf("q1", AUDIT_A)]));
  assert.deepEqual(
    orphan.reversedWithoutConsume.map((r) => [r.quoteId, r.printKey, r.number]),
    [["q1", AUDIT_A, "q1"]],
    "weight given back that was never taken",
  );
  assert.deepEqual(orphan.consumedWithoutTick, []);

  const pair = ledgerDisagreements(
    [auditQuote("q1", [])],
    inventoryOf([consumeOf("q1", AUDIT_A), reverseOf("q1", AUDIT_A)]),
  );
  assert.deepEqual(pair.consumedWithoutTick, [], "a reverse gives the weight back, so none is off the shelf");
  assert.deepEqual(pair.reversedWithoutConsume, [], "the consume it reverses is on the ledger too");

  const reticked = ledgerDisagreements(
    [auditQuote("q1", [AUDIT_A])],
    inventoryOf([
      consumeOf("q1", AUDIT_A),
      reverseOf("q1", AUDIT_A),
      ledgerMove("consume:q1:" + AUDIT_A + ":1", "consume", "q1", AUDIT_A, -30),
    ]),
  );
  assert.deepEqual(
    reticked.consumedWithoutTick.concat(reticked.reversedWithoutConsume),
    [],
    "untick then re-tick nets one consume",
  );
  assert.deepEqual(reticked.tickedWithoutConsume, [], "and the re-tick is explained by that consume");
});

test("ledger audit: a deleted order and the record side are not checked", () => {
  const deleted = ledgerDisagreements([], inventoryOf([consumeOf("q-gone", AUDIT_A), reverseOf("q-gone", AUDIT_B)]));
  assert.deepEqual(deleted.consumedWithoutTick, [], "no record left to contradict");
  assert.deepEqual(deleted.reversedWithoutConsume, [], "and no record left to be owed weight");

  /* A ticked order does not excuse a consume on another key of it. */
  const otherKey = ledgerDisagreements(
    [auditQuote("q2", [AUDIT_B])],
    inventoryOf([consumeOf("q2", AUDIT_A)]),
  );
  assert.deepEqual(
    otherKey.consumedWithoutTick.map((r) => r.printKey),
    [AUDIT_A],
    "the audit pairs per key, not per order",
  );

  /* G6: an order ticked before Inventory shipped has no ledger trace, and a tick carries
     no time of its own, so a silent tick is not evidence of anything. */
  const before = ledgerDisagreements([auditQuote("q2", [AUDIT_B])], inventoryOf([]));
  assert.deepEqual(before.tickedWithoutConsume, [], "no consume, so no stamped tick to flag");
  assert.equal(before.unstamped, 1, "and the tick carries no time to compare");
});

test("ledger audit: reading the record and the ledger changes neither", () => {
  const quotes = [auditQuote("q1", [AUDIT_A]), auditQuote("q2", [])];
  const inventory = inventoryOf([consumeOf("q1", AUDIT_A), consumeOf("q2", AUDIT_B)], ["skip:q2:" + AUDIT_B + ":0"]);
  const quotesBefore = JSON.stringify(quotes);
  const inventoryBefore = JSON.stringify(inventory);
  ledgerDisagreements(quotes, inventory);
  assert.equal(JSON.stringify(quotes), quotesBefore);
  assert.equal(JSON.stringify(inventory), inventoryBefore);
});

test(
  "ledger audit over the shop copy: no weight is off the shelf without a tick",
  { skip: haveCopy ? false : "test-data/shop-copy.json is absent (gitignored); run npm run db:copy" },
  () => {
    const { quotes, inventory } = loadCopy();
    const audit = ledgerDisagreements(quotes, inventory);
    const ticks = quotes.reduce((n, q) => n + (Array.isArray(q.completedPrints) ? q.completedPrints.length : 0), 0);
    console.log(
      "ledger audit over copy: " + quotes.length + " quotes, " + ticks + " ticked keys, " +
        (inventory.movements || []).length + " movements, " + (inventory.skipped || []).length +
        " skip entries; consumes without a tick: " + audit.consumedWithoutTick.length +
        ", reverses without a consume: " + audit.reversedWithoutConsume.length +
        ", stamped ticks without a consume: " + audit.tickedWithoutConsume.length +
        " (unstamped ticks: " + audit.unstamped + ")",
    );
    assert.deepEqual(audit.consumedWithoutTick, [], "no weight taken that the record does not tick");
    assert.deepEqual(audit.reversedWithoutConsume, [], "no weight given back that was never taken");
    assert.deepEqual(audit.tickedWithoutConsume, [], "no dated tick with its weight still on the shelf");
    assert.ok(
      audit.unstamped <= ticks,
      "the unstamped count is a subset of the record's ticks, never an invention",
    );
    if (audit.unstamped === ticks) {
      console.log("ledger audit: no tick in this copy carries a stamp yet, so the count is the whole record");
    }

    /* The control: the copy has no ledger of its own yet, so the sweep has nothing to
       catch. Take a real order, strip a real ticked key from the record and write that
       key's consume: the sweep must name the order and the piece. */
    const seeded = quotes.find((q) => Array.isArray(q.completedPrints) && q.completedPrints.length > 0);
    if (!seeded) {
      console.log("ledger audit control skipped: no order in the copy ticks a piece");
      return;
    }
    const key = seeded.completedPrints[0];
    const stripped = quotes.map((q) =>
      q === seeded ? Object.assign({}, q, { completedPrints: q.completedPrints.filter((k) => k !== key) }) : q,
    );
    const flagged = ledgerDisagreements(stripped, inventoryOf([consumeOf(seeded.id, key)])).consumedWithoutTick;
    assert.deepEqual(
      flagged.map((r) => [r.quoteId, r.printKey, r.number]),
      [[seeded.id, key, seeded.number || ""]],
      "an order whose record drops a ticked piece while the ledger keeps its consume must be named",
    );

    /* The other rule's control, on the same real key: weight given back that the ledger
       never took. */
    const orphaned = ledgerDisagreements(quotes, inventoryOf([reverseOf(seeded.id, key)])).reversedWithoutConsume;
    assert.deepEqual(
      orphaned.map((r) => [r.quoteId, r.printKey, r.number]),
      [[seeded.id, key, seeded.number || ""]],
      "a reverse with no consume behind it must be named",
    );
  },
);
