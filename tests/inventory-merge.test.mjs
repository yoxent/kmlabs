/* Weight on hand is a ledger, so a save that is behind must never remove a movement
   another page wrote, and a malformed payload must not be stored as a deduction
   nothing can reverse (docs/superpowers/specs/2026-12-06-inventory-design.md,
   Task 2 of docs/superpowers/plans/2026-12-07-inventory.md).

   The server half is checked two ways: the pure merge here, and a static pin that
   `writeState` and the blob `normalizeState` name the key at all (a whitelist that
   forgets it drops the ledger on the save's own reply, which is how categories
   once vanished). The real round trip is the browser spec. */

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  DEFAULT_WARN_GRAMS,
  normalizeInventory,
  mergeInventory,
} from "../lib/shop-model.mjs";

const move = (id, extra = {}) => ({
  id,
  materialId: "pla",
  colorId: "red",
  materialName: "PLA",
  colorName: "Red",
  hex: "#ff0000",
  deltaGrams: 1000,
  kind: "receive",
  role: "kmlabs",
  at: "2026-12-07T01:00:00.000Z",
  ...extra,
});
const consume = (id, grams = -60) =>
  move(id, { kind: "consume", deltaGrams: grams, quoteId: "q1", printKey: "p|red|0" });

const ids = (inv) => inv.movements.map((m) => m.id);

test("a state with no inventory key reads as an empty ledger at the default threshold", () => {
  assert.equal(DEFAULT_WARN_GRAMS, 250);
  assert.deepEqual(normalizeInventory(undefined), { warnGrams: 250, movements: [], skipped: [] });
  assert.deepEqual(normalizeInventory("junk"), { warnGrams: 250, movements: [], skipped: [] });
});

test("a movement that cannot be trusted is dropped, not stored", () => {
  const inv = normalizeInventory({
    movements: [
      move("ok"),
      move("frac", { deltaGrams: 1.5 }),
      move("nan", { deltaGrams: "60" }),
      move("badkind", { kind: "steal" }),
      move("", {}),
      { ...move("nomat"), materialId: "" },
      // a consume that names no quote or no print key can never be reversed
      move("c1", { kind: "consume", deltaGrams: -5, printKey: "k" }),
      move("c2", { kind: "consume", deltaGrams: -5, quoteId: "q1" }),
      null,
      "text",
    ],
  });
  assert.deepEqual(ids(inv), ["ok"]);
});

test("a duplicate movement id is kept once", () => {
  const inv = normalizeInventory({ movements: [move("a"), move("a", { deltaGrams: 5 })] });
  assert.equal(inv.movements.length, 1);
  assert.equal(inv.movements[0].deltaGrams, 1000, "the first copy wins");
});

test("only well-formed skip entries survive, once each", () => {
  const inv = normalizeInventory({
    skipped: ["skip:q1:k:0", "skip:q1:k:0", "unskip:q1:k:0", "bogus", 7, "skip:q1:k"],
  });
  assert.deepEqual(inv.skipped, ["skip:q1:k:0", "unskip:q1:k:0"]);
});

test("a threshold that is not a whole number of at least 1 falls back to the default", () => {
  for (const bad of [0, -5, 12.5, "300", NaN, Infinity, null]) {
    assert.equal(normalizeInventory({ warnGrams: bad }).warnGrams, 250, String(bad));
  }
  assert.equal(normalizeInventory({ warnGrams: 400 }).warnGrams, 400);
});

test("a write that is behind keeps every stored movement", () => {
  const stored = { warnGrams: 250, movements: [move("a"), move("b"), consume("c")], skipped: [] };
  const stale = { movements: [move("a")] }; // a page that had only read the first one
  assert.deepEqual(ids(mergeInventory(stored, stale)), ["a", "b", "c"]);
});

test("a write with no inventory key keeps what is stored", () => {
  const stored = { warnGrams: 400, movements: [move("a")], skipped: ["skip:q1:k:0"] };
  for (const none of [undefined, null, "x"]) {
    const out = mergeInventory(stored, none);
    assert.deepEqual(ids(out), ["a"]);
    assert.equal(out.warnGrams, 400);
    assert.deepEqual(out.skipped, ["skip:q1:k:0"]);
  }
});

test("two pages that each appended both survive, in stored-then-new order", () => {
  const stored = { movements: [move("a"), move("fromB")] };
  const fromA = { movements: [move("a"), move("fromA")] };
  assert.deepEqual(ids(mergeInventory(stored, fromA)), ["a", "fromB", "fromA"]);
});

test("a movement on both sides keeps the stored copy; the payload cannot rewrite history", () => {
  const stored = { movements: [move("a", { deltaGrams: 1000 })] };
  const out = mergeInventory(stored, { movements: [move("a", { deltaGrams: 999999 })] });
  assert.equal(out.movements.length, 1);
  assert.equal(out.movements[0].deltaGrams, 1000);
});

test("the payload cannot delete a movement by sending an empty list", () => {
  const stored = { movements: [move("a")], skipped: ["skip:q1:k:0"] };
  const out = mergeInventory(stored, { movements: [], skipped: [] });
  assert.deepEqual(ids(out), ["a"]);
  assert.deepEqual(out.skipped, ["skip:q1:k:0"]);
});

test("skip entries union too, so an unskip and a skip from two pages both stay", () => {
  const out = mergeInventory(
    { skipped: ["skip:q1:k:0"] },
    { skipped: ["skip:q1:k:0", "unskip:q1:k:0"] },
  );
  assert.deepEqual(out.skipped, ["skip:q1:k:0", "unskip:q1:k:0"]);
});

test("the threshold is last-write-wins; an invalid or missing one keeps the stored value", () => {
  const stored = { warnGrams: 400, movements: [] };
  assert.equal(mergeInventory(stored, { warnGrams: 100 }).warnGrams, 100);
  assert.equal(mergeInventory(stored, { warnGrams: 0 }).warnGrams, 400);
  assert.equal(mergeInventory(stored, { warnGrams: "100" }).warnGrams, 400);
  assert.equal(mergeInventory(stored, {}).warnGrams, 400);
});

test("merging into nothing stored takes the payload's movements", () => {
  assert.deepEqual(ids(mergeInventory(undefined, { movements: [move("a")] })), ["a"]);
});

test("a malformed movement in the payload is not merged in", () => {
  const out = mergeInventory({ movements: [move("a")] }, { movements: [move("bad", { deltaGrams: 0.5 })] });
  assert.deepEqual(ids(out), ["a"]);
});

test("writeState and the blob name the key, so the save's reply cannot drop the ledger", async () => {
  const state = await readFile("lib/state.ts", "utf8");
  const write = state.slice(state.indexOf("export async function writeState"));
  assert.match(write, /merged\.inventory\s*=\s*mergeInventory\(/, "writeState must merge the ledger");
  assert.match(write, /\.inventory/, "writeState must read the stored ledger");
  assert.match(state, /function validateState[\s\S]*inventory/, "validateState must shape-check it");

  const blob = await readFile("webapp/index.html", "utf8");
  assert.match(blob, /var inventory = normalizeInventory\(raw\.inventory\)/, "normalizeState must read it");
  /* Named, not ordered: the returned state must carry the ledger whatever else
     it grows (a key between `categories` and `inventory` is not a regression). */
  assert.match(
    blob,
    /inventory: inventory/,
    "normalizeState's returned state must carry it",
  );
});
