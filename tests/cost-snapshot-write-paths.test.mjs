import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { captureLineCost, deriveRates, mergeQuoteCostSnapshots } from "../lib/shop-model.mjs";

/* Reproduces the data loss seen on 2026-11-28: recorded costs vanished from the
   shop. Every write path has to be checked, because the protection was added to
   one of them and the app has more than one.

   These are model-level tests on purpose. writeState needs a database; the rule
   it must follow is pure, and proving the rule is what identifies the bug. */

const RATES = deriveRates({ filaments: [{ id: "pla", name: "PLA", spoolPrice: 600, netGrams: 1000 }] });
const PRODUCT = {
  id: "p1", name: "Case", parts: [{ id: "a", grams: 20, minutes: 120, materialId: "pla" }],
  batchQuantity: 12, successfulQuantity: 12, laborCost: 22, printerId: "printer",
};

/* A stored capture taken a known moment in the past. The timestamp is fixed
   rather than "now" on purpose: a fixture that stamps itself at call time can
   land in the same millisecond as the incoming capture the test compares
   against, and the merge rule prefers the strictly newer of the two — so the
   test would pass or fail depending on how fast the machine was. */
function storedAt(iso) {
  const snap = captureLineCost(PRODUCT, RATES);
  snap.at = iso;
  return snap;
}
function stored() {
  return [{
    id: "q1",
    number: "KT00001",
    lines: [{
      id: "l1", productId: "p1", qty: 2, unitPrice: 500,
      costSnapshot: storedAt("2026-11-01T00:00:00.000Z"),
      costHistory: [],
    }],
  }];
}

/* The shape a page built before the feature sends: same quote, same line id,
   same product, no cost at all. */
function staleSave() {
  return [{ id: "q1", number: "KT00001", lines: [{ id: "l1", productId: "p1", qty: 2, unitPrice: 500 }] }];
}

test("a save from a page that never saw a cost cannot erase it", () => {
  const merged = mergeQuoteCostSnapshots(stored(), staleSave());
  assert.ok(merged[0].lines[0].costSnapshot, "the recorded cost survived");
});

test("a save from a page with a different quote id still finds the order", () => {
  /* A rebuilt record keeps its number, and the number is what identifies the
     order to the shop and the buyer. Matching on it is what stops a rebuild
     from losing the costs. */
  const incoming = [{ id: "q-REBUILT", number: "KT00001", lines: [{ id: "l1", productId: "p1", qty: 2, unitPrice: 500 }] }];
  const merged = mergeQuoteCostSnapshots(stored(), incoming);
  assert.ok(merged[0].lines[0].costSnapshot, "the recorded cost survived the rebuild");
});

test("a save that rebuilds the line with a new line id keeps the cost", () => {
  const incoming = [{ id: "q1", number: "KT00001", lines: [{ id: "l-NEW", productId: "p1", qty: 2, unitPrice: 500 }] }];
  const merged = mergeQuoteCostSnapshots(stored(), incoming);
  assert.ok(merged[0].lines[0].costSnapshot, "matched by product and quantity, not by id");
});

test("two lines for the same product keep their own costs", () => {
  /* Ordinary on this shop: two colour ways of one case. A signature match must
     not let the first one's capture be applied to the second. */
  const two = [{
    id: "q1", number: "KT00001",
    lines: [
      { id: "l1", productId: "p1", qty: 2, costSnapshot: { productId: "p1", unitCost: 10, totalLoss: false, at: "2026-01-01T00:00:00.000Z" } },
      { id: "l2", productId: "p1", qty: 2, costSnapshot: { productId: "p1", unitCost: 99, totalLoss: false, at: "2026-01-01T00:00:00.000Z" } },
    ],
  }];
  const incoming = [{
    id: "q1", number: "KT00001",
    lines: [{ id: "l-A", productId: "p1", qty: 2 }, { id: "l-B", productId: "p1", qty: 2 }],
  }];
  const merged = mergeQuoteCostSnapshots(two, incoming);
  /* Paired by order of appearance: the first rebuilt line takes the first
     stored capture, the second takes the second. */
  assert.equal(merged[0].lines[0].costSnapshot.unitCost, 10);
  assert.equal(merged[0].lines[1].costSnapshot.unitCost, 99);
});

test("a line whose quantity changed is not handed a cost for a different amount", () => {
  const incoming = [{ id: "q1", number: "KT00001", lines: [{ id: "l-NEW", productId: "p1", qty: 7 }] }];
  const merged = mergeQuoteCostSnapshots(stored(), incoming);
  /* The unit cost is still valid — only the multiplier changed — so a match on
     product alone would be safe. Requiring the quantity too is stricter than
     needed, and that is the honest default: no plausible-looking mismatch. */
  assert.equal(merged[0].lines[0].costSnapshot, undefined);
});

test("every quote in a save is protected, not just the first", () => {
  const two = [
    ...stored(),
    { id: "q2", number: "KT00002", lines: [{ id: "l2", productId: "p1", qty: 1, costSnapshot: captureLineCost(PRODUCT, RATES) }] },
  ];
  const incoming = [
    { id: "q1", number: "KT00001", lines: [{ id: "l1", productId: "p1", qty: 2 }] },
    { id: "q2", number: "KT00002", lines: [{ id: "l2", productId: "p1", qty: 1 }] },
  ];
  const merged = mergeQuoteCostSnapshots(two, incoming);
  assert.ok(merged[0].lines[0].costSnapshot);
  assert.ok(merged[1].lines[0].costSnapshot);
});

test("an incoming save that carries a cost keeps its own", () => {
  const fresh = captureLineCost(PRODUCT, RATES);
  const incoming = [{ id: "q1", number: "KT00001", lines: [{ id: "l1", productId: "p1", qty: 2, costSnapshot: fresh }] }];
  const merged = mergeQuoteCostSnapshots(stored(), incoming);
  assert.deepEqual(merged[0].lines[0].costSnapshot, fresh);
});

/* ---------------- the write paths ---------------- */

test("the shop write endpoint and the public order endpoint share one rule", async () => {
  /* /api/state/write calls mergeQuoteCostSnapshots. /api/orders calls
     writeState too, so whatever writeState does applies to both. This asserts
     the rule lives in writeState rather than in one route, which is what went
     wrong: a route can only be safe if the protection is not opt-in. */
  const src = await readFile("lib/state.ts", "utf8");
  assert.match(src, /mergeQuoteCostSnapshots/, "writeState must apply the protection");
  const write = src.slice(src.indexOf("export async function writeState"));
  assert.match(write, /mergeQuoteCostSnapshots/, "it must be inside writeState itself");
});

test("the preset text library is protected inside writeState, not by one route", async () => {
  /* Same failure this file was written for: a protection wired into a route
     leaves the other route unprotected. Both the shop save and the public order
     write go through writeState, so the rule has to live there. */
  const src = await readFile("lib/state.ts", "utf8");
  const write = src.slice(src.indexOf("export async function writeState"));
  assert.match(write, /mergeTextPresets/, "writeState must keep a library it was not sent");
  assert.match(write, /mergeCategories/, "writeState must keep the category list a page never sent");
});
